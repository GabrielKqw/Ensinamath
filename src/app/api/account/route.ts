import { createClient } from "@supabase/supabase-js";
import { authUnavailable, openAccount, privateJson, readPrivatePost } from "@/features/account/auth-server";
import { localObject } from "@/features/daily-challenge/local-storage";

const reply = (status: string, code = 200) => privateJson({ status }, code);

export async function POST(request: Request) {
  const account = await openAccount();
  if (!account) return reply("disabled", 503);
  const form = localObject(await readPrivatePost(request, account.config.site, 4096));
  if (!form) return reply("invalid", 400);
  const { action, expected, confirmed } = form;
  const { client } = account;
  try {
    if (action === "google") {
      const url = await account.beginGoogle(expected);
      return url ? privateJson({ status: "redirect", url }) : reply("unavailable", 503);
    }

    if (action !== "logout" && action !== "verify_delete" && action !== "delete") return reply("invalid", 400);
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
    if (action === "verify_delete") {
      const session = await account.sessionId();
      if (!session) return reply("session", 401);
      const url = await account.beginGoogle(user.id, session);
      return url ? privateJson({ status: "redirect", url }) : reply("unavailable", 503);
    }
    if (confirmed !== true) return reply("invalid", 400);
    if (!await account.deletionAllowed()) return reply("verify_delete", 403);
    const adminKey = process.env.SUPABASE_AUTH_ADMIN_KEY;
    if (!adminKey) return reply("unavailable", 503);
    const admin = createClient(account.config.url, adminKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(5_000) }) },
    });
    if ((await admin.auth.admin.deleteUser(user.id)).error) return reply("unavailable", 503);
    account.clear();
    return reply("deleted");
  } catch {
    return reply("unavailable", 503);
  }
}
