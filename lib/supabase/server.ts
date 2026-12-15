import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getPublicEnv } from "@/lib/env";

/**
 * Cliente do Supabase para o servidor (Server Components, Server Actions, rotas).
 *
 * Usa a chave PÚBLICA + a sessão do usuário guardada em cookies: toda consulta
 * passa pela RLS com a identidade de quem está logado. Não existe cliente com
 * chave secreta (service_role) neste projeto.
 *
 * Com `cacheComponents`, quem chamar esta função lê cookies da requisição e
 * precisa estar dentro de `<Suspense>` (ver guia "authentication-with-cache-components").
 *
 * `connection()`: tudo que usa o Supabase é da requisição atual. Sem isto, o Next
 * tenta pré-renderizar com os cookies e esbarra no Date.now() que o Supabase usa
 * ao validar o token. Em Server Actions e rotas, apenas segue. Não usar dentro de
 * "use cache".
 */
export async function createSupabaseServerClient() {
  await connection();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicEnv();
  const cookieStore = await cookies();

  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components não podem gravar cookies; a renovação da sessão
          // é feita no proxy (proxy.ts). Aqui basta ignorar.
        }
      },
    },
  });
}
