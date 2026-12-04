import { NextResponse, type NextRequest } from "next/server";
import { accountConfig, openAccount, privateHeaders } from "@/features/account/auth-server";

export async function GET(request: NextRequest) {
  const account = await openAccount();
  if (!account) return new Response("Contas indisponíveis.", { status: 503, headers: privateHeaders });
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const providerError = params.get("error") ?? params.get("error_code");
  const flow = account.takeGoogleFlow();
  let state = "oauth-invalido";
  if (flow && providerError) {
    state = providerError === "access_denied" ? "oauth-cancelado" : "oauth-indisponivel";
  } else if (flow && code && params.getAll("code").length === 1 && /^[A-Za-z0-9_-]{16,256}$/.test(code)) {
    try {
      state = await account.establishGoogle(code, flow);
    } catch {
      state = "oauth-indisponivel";
    }
  }
  return NextResponse.redirect(new URL("/conta?estado=" + state, account.config.site), { headers: privateHeaders });
}

export function HEAD() {
  return new Response(null, { status: accountConfig() ? 200 : 503, headers: privateHeaders });
}
