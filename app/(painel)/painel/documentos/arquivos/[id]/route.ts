import { NextResponse, type NextRequest } from "next/server";
import { obterContexto } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Abre um arquivo de documento: confere a sessão, lê o registro (RLS: só quem
 * vê o documento) e redireciona para um link temporário (60 s) do Storage, que
 * também aplica a política do bucket privado. O arquivo nunca é público.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexto = await obterContexto();
  if (!contexto?.organizacao || !/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Não encontrado.", { status: 404 });

  const supabase = await createSupabaseServerClient();
  const { data: arquivo } = await supabase
    .from("documento_arquivos")
    .select("caminho")
    .eq("id", id)
    .neq("situacao", "pendente")
    .eq("organizacao_id", contexto.organizacao.id)
    .maybeSingle();
  if (!arquivo) return new NextResponse("Não encontrado.", { status: 404 });

  const { data, error } = await supabase.storage.from("documentos").createSignedUrl(arquivo.caminho, 60);
  if (error || !data?.signedUrl) {
    console.error("[arquivo de documento]", error?.message);
    return new NextResponse("Arquivo indisponível.", { status: 404 });
  }
  const resposta = NextResponse.redirect(data.signedUrl, 303);
  resposta.headers.set("Cache-Control", "private, no-store");
  return resposta;
}
