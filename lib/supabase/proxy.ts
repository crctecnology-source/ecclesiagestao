import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";

/**
 * Renova a sessão do Supabase a cada requisição (padrão do @supabase/ssr) e
 * devolve quem está logado. Server Components não podem gravar cookies, então
 * a renovação do token acontece aqui, no proxy.
 */
export async function atualizarSessao(request: NextRequest) {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        // Evita que uma CDN guarde respostas com cookies de sessão.
        for (const [chave, valor] of Object.entries(headers ?? {})) response.headers.set(chave, valor);
      },
    },
  });

  // Não colocar nada entre a criação do cliente e esta chamada (orientação do Supabase).
  const { data } = await supabase.auth.getClaims();
  const usuarioId = data?.claims?.sub ?? null;

  return { response: () => response, usuarioId };
}
