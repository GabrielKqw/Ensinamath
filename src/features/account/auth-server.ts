import "server-only";

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { isAuthRetryableFetchError, type AuthError, type AuthResponse } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isUuid } from "../daily-challenge/challenge-contracts";

export const sessionCookie = "ensinamath-auth";
export const recoveryCookie = "ensinamath-recovery";
const ownerCookie = "ensinamath-account-owner";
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
  const jar = await cookies();
  const options = { path: "/", secure: config.secure, httpOnly: true, sameSite: "lax" as const };
  const owner = () => {
    const id = jar.get(ownerCookie)?.value;
    return isUuid(id) ? id : undefined;
  };
  const rememberOwner = (id: string) => jar.set(ownerCookie, id, { ...options, maxAge: 400 * 86400 });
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
    if (!jar.getAll().some(({ name }) => name === sessionCookie || name.startsWith(sessionCookie + "."))) {
      return { data: { user: null }, error: null };
    }
    const result = await client.auth.getUser();
    if (result.data.user && owner() !== result.data.user.id) rememberOwner(result.data.user.id);
    return result;
  };
  async function establish(signIn: () => Promise<AuthResponse>, expected?: string) {
    const existing = await getUser();
    if (authUnavailable(existing.error)) return { blocked: false, error: existing.error };
    const previous = existing.data.user?.id ?? owner() ?? expected;
    const updates: CookieUpdate[] = [];
    pending = updates;
    try {
      const result = await signIn();
      if (result.error || !result.data.user) return { blocked: false, error: result.error, accepted: false };
      if (previous && result.data.user.id !== previous) return { blocked: true, error: null };
      for (const update of updates) jar.set(update.name, update.value, update.options);
      rememberOwner(result.data.user.id);
      return { blocked: false, error: null, accepted: true };
    } finally {
      pending = undefined;
    }
  }
  const clear = () => {
    for (const { name } of jar.getAll()) {
      if (name === sessionCookie || name.startsWith(sessionCookie + ".") || name === sessionCookie + "-code-verifier" ||
        name === recoveryCookie || name === ownerCookie) {
        jar.set(name, "", { ...options, maxAge: 0 });
      }
    }
  };
  const setRecovery = (sessionId: string) => jar.set(recoveryCookie, sessionId, {
    path: "/", maxAge: sessionId ? 900 : 0, secure: config.secure, httpOnly: true, sameSite: "lax",
  });
  const sessionId = async () => (await client.auth.getClaims()).data?.claims.session_id;
  const recoveryAllowed = async () => {
    const token = jar.get(recoveryCookie)?.value;
    return Boolean(token && token === await sessionId());
  };
  return { client, config, getUser, owner, establish, clear, setRecovery, sessionId, recoveryAllowed };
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
