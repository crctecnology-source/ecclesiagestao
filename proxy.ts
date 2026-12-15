import { NextResponse, type NextRequest } from "next/server";
import { DESTINO_PADRAO, rotaPrivada, rotaSoVisitante } from "@/lib/rotas";
import { atualizarSessao } from "@/lib/supabase/proxy";

/**
 * Proxy (antigo middleware): renova a sessão do Supabase e faz os redirecionamentos rápidos.
 * - Sem login em área privada → /entrar?proximo=<endereço pedido>
 * - Logado em /entrar, /cadastro ou /recuperar-senha → painel
 */
export async function proxy(request: NextRequest) {
  const { response, usuarioId } = await atualizarSessao(request);
  const { pathname, search } = request.nextUrl;

  const redirecionar = (destino: string) => {
    const url = request.nextUrl.clone();
    const [caminho, consulta = ""] = destino.split("?");
    url.pathname = caminho;
    url.search = consulta;
    const resposta = NextResponse.redirect(url);
    // Mantém os cookies de sessão renovados nesta requisição.
    for (const cookie of response().cookies.getAll()) resposta.cookies.set(cookie);
    return resposta;
  };

  if (!usuarioId && rotaPrivada(pathname)) {
    return redirecionar(`/entrar?proximo=${encodeURIComponent(`${pathname}${search}`)}`);
  }
  if (usuarioId && rotaSoVisitante(pathname)) {
    return redirecionar(DESTINO_PADRAO);
  }
  return response();
}

export const config = {
  matcher: [
    // Tudo, menos arquivos estáticos e ícones.
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
