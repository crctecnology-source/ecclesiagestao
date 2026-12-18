import { NextResponse, type NextRequest } from "next/server";
import { obterContexto } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Abre um comprovante: confere a sessão, lê o registro (RLS: só quem vê o
 * lançamento) e redireciona para um link temporário (60 s) do Storage, que
 * também aplica a política do bucket privado. O arquivo nunca é público.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexto = await obterContexto();
  if (!contexto?.organizacao || !/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Não encontrado.", { status: 404 });

  const supabase = await createSupabaseServerClient();
  const { data: anexo } = await supabase
    .from("lancamento_anexos")
    .select("caminho, nome_arquivo")
    .eq("id", id)
    .neq("situacao", "pendente")
    .eq("organizacao_id", contexto.organizacao.id)
    .maybeSingle();
  if (!anexo) return new NextResponse("Não encontrado.", { status: 404 });

  const { data, error } = await supabase.storage.from("comprovantes").createSignedUrl(anexo.caminho, 60);
  if (error || !data?.signedUrl) {
    console.error("[comprovante]", error?.message);
    return new NextResponse("Arquivo indisponível.", { status: 404 });
  }
  const resposta = NextResponse.redirect(data.signedUrl, 303);
  resposta.headers.set("Cache-Control", "private, no-store");
  return resposta;
}
