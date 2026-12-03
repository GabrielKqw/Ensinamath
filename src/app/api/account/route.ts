import { createClient, type AuthError } from "@supabase/supabase-js";
import { authUnavailable, openAccount, privateJson, readPrivatePost } from "@/features/account/auth-server";
import { localObject } from "@/features/daily-challenge/local-storage";

const reply = (status: string, code = 200) => privateJson({ status }, code);
const validEmail = (value: unknown): value is string => typeof value === "string" && value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validPassword = (value: unknown): value is string => typeof value === "string" &&
  value.length > 0 && new TextEncoder().encode(value).length <= 72;
const validNewPassword = (value: unknown): value is string => validPassword(value) && value.length >= 8;

function emailRequested(error: AuthError | null) {
  return authUnavailable(error) ? reply("unavailable", 503) : reply("email_requested");
}

export async function POST(request: Request) {
  const account = await openAccount();
  if (!account) return reply("disabled", 503);
  const form = localObject(await readPrivatePost(request, account.config.site, 4096));
  if (!form) return reply("invalid", 400);
  const { action, email, password, expected, confirmed } = form;
  const { client } = account;
  try {
    if (action === "register" || action === "login" || action === "recover") {
      if (!validEmail(email)) return reply("invalid", 400);
      if (action === "recover") {
        const result = await client.auth.resetPasswordForEmail(email);
        return emailRequested(result.error);
      }
      if (!validPassword(password) || (action === "register" && !validNewPassword(password))) return reply("invalid", 400);
      if (action === "register") {
        if (account.owner()) return reply("leave_first", 409);
        const result = await client.auth.signUp({ email, password });
        if (result.data.session) await client.auth.signOut({ scope: "local" });
        return emailRequested(result.error);
      }
      const { error, blocked, accepted } = await account.establish(() => client.auth.signInWithPassword({ email, password }),
        typeof expected === "string" ? expected : undefined);
      if (error) return authUnavailable(error) ? reply("unavailable", 503) : reply("credentials", 400);
      if (blocked) return reply("leave_first", 409);
      if (!accepted) return reply("credentials", 400);
      account.setRecovery("");
      return reply("signed_in");
    }

    const { data: { user }, error } = await account.getUser();
    if (action === "logout") {
      if (user && user.id !== expected) return reply("session", 401);
      if (!user && account.owner() && account.owner() !== expected) return reply("session", 401);
      if (user) {
        const { error: logoutError } = await client.auth.signOut({ scope: "local" });
        if (logoutError && confirmed !== true) return reply("unavailable", 503);
      } else if (authUnavailable(error) && confirmed !== true) {
        return reply("unavailable", 503);
      }
      account.clear();
      return reply("signed_out");
    }
    if (authUnavailable(error)) return reply("unavailable", 503);
    if (!user || user.id !== expected) return reply("session", 401);
    if (action === "reset") {
      if (!await account.recoveryAllowed()) return reply("session", 401);
      if (!validNewPassword(password)) return reply("invalid", 400);
      const { error: updateError } = await client.auth.updateUser({ password });
      if (updateError) return authUnavailable(updateError) ? reply("unavailable", 503) : reply("password", 400);
      account.setRecovery("");
      return reply("password_changed");
    }
    if (action === "delete") {
      if (confirmed !== true || !validPassword(password) || !user.email) return reply("invalid", 400);
      const adminKey = process.env.SUPABASE_AUTH_ADMIN_KEY;
      if (!adminKey) return reply("unavailable", 503);
      const options = { auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(5_000) }) } };
      const verifier = createClient(account.config.url, account.config.key, options);
      const verified = await verifier.auth.signInWithPassword({ email: user.email, password });
      if (authUnavailable(verified.error)) return reply("unavailable", 503);
      if (verified.data.user?.id !== user.id) return reply("credentials", 400);
      const admin = createClient(account.config.url, adminKey, options);
      const deleted = await admin.auth.admin.deleteUser(user.id);
      if (deleted.error) {
        await verifier.auth.signOut({ scope: "local" });
        return reply("unavailable", 503);
      }
      account.clear();
      return reply("deleted");
    }
    return reply("invalid", 400);
  } catch {
    return reply("unavailable", 503);
  }
}
