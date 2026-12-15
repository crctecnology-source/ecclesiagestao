import { z } from "zod";

/**
 * Variáveis de ambiente públicas (vão para o navegador).
 *
 * - Os valores ficam em `.env.local` (fora do Git) e nas variáveis da Vercel.
 * - Os nomes precisam aparecer por extenso (`process.env.NEXT_PUBLIC_...`) para o
 *   Next.js embutir o valor no código do navegador.
 * - A leitura é feita só quando alguém pede, para o build não exigir as chaves
 *   enquanto nenhuma tela usa o Supabase.
 * - Chave secreta (service role) NUNCA entra aqui: se um dia for indispensável,
 *   fica em um arquivo com `import "server-only"`.
 */
/**
 * A chave pública pode estar no formato novo (`sb_publishable_...`) ou no antigo
 * (JWT com papel `anon`). Chaves secretas — `sb_secret_...` ou JWT `service_role` —
 * são recusadas, porque tudo que começa com NEXT_PUBLIC_ vai para o navegador.
 */
function ehChaveSecreta(chave: string): boolean {
  if (chave.startsWith("sb_secret_")) return true;
  const partes = chave.split(".");
  if (partes.length !== 3) return false;
  try {
    const conteudo = JSON.parse(atob(partes[1].replace(/-/g, "+").replace(/_/g, "/"))) as { role?: unknown };
    return conteudo.role !== "anon";
  } catch {
    return true; // JWT ilegível: na dúvida, recusa.
  }
}

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/, error: "URL do Supabase inválida" }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string({ error: "Chave pública do Supabase ausente" })
    .min(20, "Chave pública do Supabase muito curta")
    .refine((v) => !ehChaveSecreta(v), "Use a chave PÚBLICA (publishable ou anon), nunca a secreta"),
});

export type PublicEnv = z.infer<typeof publicSchema>;

export function getPublicEnv(): PublicEnv {
  const result = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  if (!result.success) {
    const problemas = result.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuração do Supabase incompleta (veja .env.example):\n${problemas}`);
  }
  return result.data;
}
