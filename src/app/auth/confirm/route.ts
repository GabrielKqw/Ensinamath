import { NextResponse, type NextRequest } from "next/server";
import { accountConfig, authUnavailable, openAccount, privateHeaders } from "@/features/account/auth-server";

export async function GET(request: NextRequest) {
  const account = await openAccount();
  if (!account) return new Response("Contas indisponíveis.", { status: 503, headers: privateHeaders });
  const token_hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  let state = "link-invalido";
  if (token_hash && /^[A-Za-z0-9_-]{16,256}$/.test(token_hash) && (type === "email" || type === "recovery")) {
    try {
      const { error, blocked, accepted } = await account.establish(() => account.client.auth.verifyOtp({ token_hash, type }));
      if (authUnavailable(error)) {
        state = "link-indisponivel";
      } else if (blocked) {
        state = "link-outra-conta";
      } else if (accepted) {
        const sessionId = type === "recovery" ? await account.sessionId() : "";
        if (sessionId !== undefined) {
          account.setRecovery(sessionId);
          state = type === "email" ? "confirmado" : "redefinir";
        }
      }
    } catch {
      state = "link-indisponivel";
    }
  }
  return NextResponse.redirect(new URL("/conta?estado=" + state, account.config.site), { headers: privateHeaders });
}

export function HEAD() {
  return new Response(null, { status: accountConfig() ? 200 : 503, headers: privateHeaders });
}
