import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isUuid } from "../daily-challenge/challenge-contracts";

const sessionCookie = "ensinamath-google-auth";
const ownerCookie = "ensinamath-account-owner";
const oauthCookie = "ensinamath-google-flow";
const deletionCookie = "ensinamath-google-delete";
const confirmationSeconds = 300;
export const googleCallbackPath = "/auth/callback";
export const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export function accountConfig() {
  if (process.env.ACCOUNTS_ENABLED !== "1") return null;
  const { SUPABASE_AUTH_URL: url, SUPABASE_AUTH_KEY: key, ACCOUNT_SITE_URL: site } = process.env;
  if (!url || !key || !site) return null;
  try {
    const auth = new URL(url);
    const app = new URL(site);
    if (auth.origin !== url || app.origin !== site) return null;
    for (const endpoint of [auth, app]) {
      if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && endpoint.hostname === "127.0.0.1")) return null;
    }
    return { url, key, site, secure: app.protocol === "https:" };
  } catch {
    return null;
  }
}

export function privateJson<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: privateHeaders });
}

export function authUnavailable(error: AuthError | null) {
  return error !== null && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500);
}

export async function openAccount() {
  const config = accountConfig();
  if (!config) return null;
  const { url: authUrl, site } = config;
  const jar = await cookies();
  const options = { path: "/", secure: config.secure, httpOnly: true, sameSite: "lax" as const };
  const owner = () => {
    const id = jar.get(ownerCookie)?.value;
    return isUuid(id) ? id : undefined;
  };
  const rememberOwner = (id: string) => jar.set(ownerCookie, id, { ...options, maxAge: 400 * 86400 });
  const expire = (name: string) => jar.set(name, "", { ...options, maxAge: 0 });
  const shortCookie = (name: string, value: string) => jar.set(name, value, { ...options, maxAge: confirmationSeconds });
  type CookieUpdate = { name: string; value: string; options: CookieOptions };
  let pending: CookieUpdate[] | undefined;
  const client = createServerClient(config.url, config.key, {
    cookieOptions: { ...options, name: sessionCookie },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (updates) => {
        if (pending) pending.push(...updates);
        else for (const update of updates) jar.set(update.name, update.value, update.options);
      },
    },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(5_000) }) },
  });
  const getUser = async () => {
    if (!jar.getAll().some(({ name }) => isSessionCookie(name))) {
      return { data: { user: null }, error: null };
    }
    const result = await client.auth.getUser();
    if (result.data.user && !result.data.user.identities?.some(({ provider }) => provider === "google")) {
      return { data: { user: null }, error: null };
    }
    if (result.data.user && owner() !== result.data.user.id) rememberOwner(result.data.user.id);
    return result;
  };
  const sessionId = async () => (await client.auth.getClaims()).data?.claims.session_id;
  function deletionSignature(id: string, expires: number) {
    const secret = process.env.ACCOUNT_PROGRESS_SECRET;
    if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) return null;
    return createHmac("sha256", Buffer.from(secret, "hex")).update(`account-delete:v1:${id}:${expires}`).digest();
  }
  async function deletionAllowed() {
    const proof = jar.get(deletionCookie)?.value;
    const match = /^(\d{10})\.([0-9a-f]{64})$/.exec(proof ?? "");
    if (!match || Number(match[1]) <= Date.now() / 1000) return false;
    const id = await sessionId();
    const signed = isUuid(id) ? deletionSignature(id, Number(match[1])) : null;
    return signed !== null && timingSafeEqual(signed, Buffer.from(match[2], "hex"));
  }
  async function beginGoogle(expected: unknown, deletionSession?: string) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL(googleCallbackPath, site).href,
        scopes: "openid email profile",
        queryParams: { prompt: "select_account" },
        skipBrowserRedirect: true,
      },
    });
    if (error || !data.url || !data.flowId) return null;
    const url = new URL(data.url);
    if (url.origin !== authUrl || url.pathname !== "/auth/v1/authorize") return null;
    const savedOwner = owner() ?? (isUuid(expected) ? expected : "");
    expire(deletionCookie);
    shortCookie(oauthCookie, [data.flowId, savedOwner, deletionSession ?? ""].join(":"));
    return url.href;
  }
  function takeGoogleFlow() {
    const value = jar.get(oauthCookie)?.value;
    if (!value) return null;
    expire(oauthCookie);
    const [flowId, expected, deletionSession] = value.split(":");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(flowId) || (expected && !isUuid(expected)) ||
        (deletionSession && (!expected || !isUuid(deletionSession)))) return null;
    return { flowId, expected, deletionSession };
  }
  async function establishGoogle(code: string, { flowId, expected, deletionSession }: NonNullable<ReturnType<typeof takeGoogleFlow>>) {
    const existing = await getUser();
    if (authUnavailable(existing.error)) return "oauth-indisponivel";
    if (deletionSession && (existing.data.user?.id !== expected || await sessionId() !== deletionSession)) return "oauth-invalido";
    const previous = existing.data.user?.id ?? owner() ?? expected;
    const updates: CookieUpdate[] = [];
    pending = updates;
    let accepted = false;
    let sessionUpdatesStart = 0;
    try {
      const { data, error } = await client.auth.exchangeCodeForSession(code, { flowId });
      if (authUnavailable(error)) return "oauth-indisponivel";
      if (!data.session?.provider_token || !data.user?.identities?.some(({ provider }) => provider === "google")) return "oauth-invalido";
      if (previous && data.user.id !== previous) return "oauth-outra-conta";

      // Save only the Supabase session. RoadMath does not use Google's provider tokens.
      const { access_token, refresh_token } = data.session;
      sessionUpdatesStart = updates.length;
      const session = await client.auth.setSession({ access_token, refresh_token });
      if (authUnavailable(session.error)) return "oauth-indisponivel";
      if (session.data.user?.id !== data.user.id) return "oauth-invalido";
      if (deletionSession) {
        const id = await sessionId();
        const expires = Math.floor(Date.now() / 1000) + confirmationSeconds;
        const signed = isUuid(id) && id !== deletionSession ? deletionSignature(id, expires) : null;
        if (!signed) return "oauth-indisponivel";
        shortCookie(deletionCookie, `${expires}.${signed.toString("hex")}`);
      }
      rememberOwner(data.user.id);
      accepted = true;
      return deletionSession ? "exclusao-verificada" : "conectado";
    } finally {
      pending = undefined;
      for (const [index, update] of updates.entries()) {
        if (!isSessionCookie(update.name) || (accepted && index >= sessionUpdatesStart)) {
          jar.set(update.name, update.value, update.options);
        }
      }
    }
  }
  function isSessionCookie(name: string) {
    return name === sessionCookie || name.startsWith(sessionCookie + ".");
  }
  const clear = () => {
    for (const { name } of jar.getAll()) {
      if (isSessionCookie(name) || name.startsWith(sessionCookie + "-") ||
          name === oauthCookie || name === deletionCookie || name === ownerCookie) expire(name);
    }
  };
  return { client, config, getUser, owner, beginGoogle, takeGoogleFlow, establishGoogle, clear, sessionId, deletionAllowed };
}

export async function readPrivatePost(request: Request, site: string, limit: number) {
  if (request.headers.get("origin") !== site || !request.headers.get("content-type")?.startsWith("application/json")) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    return null;
  }
}
