import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { destinoSeguro } from "@/lib/rotas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Destino dos links enviados por e-mail (confirmação de cadastro e nova senha).
 * Aceita os dois formatos do Supabase:
 * - `?code=...` (padrão, fluxo PKCE)
 * - `?token_hash=...&type=...` (modelos de e-mail personalizados)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const destino = destinoSeguro(searchParams.get("proximo"));
  const supabase = await createSupabaseServerClient();

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type") as EmailOtpType | null;

  let erro: string | null = null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    erro = error?.message ?? null;
  } else if (tokenHash && tipo) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
    erro = error?.message ?? null;
  } else {
    erro = "link sem código";
  }

  const url = request.nextUrl.clone();
  url.search = "";
  if (erro) {
    console.error("[auth/callback]", erro);
    url.pathname = "/entrar";
    url.searchParams.set("erro", "link");
    return NextResponse.redirect(url);
  }
  const [caminho, consulta = ""] = destino.split("?");
  url.pathname = caminho;
  url.search = consulta;
  return NextResponse.redirect(url);
}
