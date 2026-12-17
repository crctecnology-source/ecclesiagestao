"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode, type Nivel } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { FINALIDADES, type Finalidade } from "./links";
import { aprovacaoSchema, fimDoDia, linkSchema, recusaSchema } from "./schemas";

/**
 * Ações internas da secretaria digital. A organização vem sempre da sessão;
 * a permissão é conferida aqui e de novo no banco (RLS e funções), por unidade.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const NAO_SALVO: EstadoFormulario = { tipo: "erro", mensagem: "Registro não encontrado ou sem permissão para alterá-lo." };

async function exigirNivel(minimo: Nivel, finalidade: Finalidade = "cadastro") {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, FINALIDADES[finalidade].modulo, minimo) ? contexto : null;
}

export async function criarLink(finalidade: Finalidade, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2, finalidade);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["unidadeId", "titulo", "validoAte", "limiteEnvios"] as const);
  const r = linkSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("links_cadastro")
    .insert({
      organizacao_id: contexto.organizacao.id,
      unidade_id: r.data.unidadeId,
      titulo: r.data.titulo,
      expira_em: fimDoDia(r.data.validoAte),
      limite_envios: r.data.limiteEnvios,
      finalidade,
    })
    .select("id");
  if (error) {
    if (error.code === "22023" && /validade|1 ano/.test(error.message)) return { erros: { validoAte: [error.message] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "criarLink"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath(FINALIDADES[finalidade].base, "layout");
  redirect(`${FINALIDADES[finalidade].base}/links/${data[0].id}`);
}

export async function desativarLink(finalidade: Finalidade, id: string): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2, finalidade);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("links_cadastro")
    .update({ situacao: "desativado" })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .eq("finalidade", finalidade)
    .eq("situacao", "ativo")
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "desativarLink") };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(FINALIDADES[finalidade].base, "layout");
  return { tipo: "sucesso", mensagem: "Link desativado. Quem abrir o link verá que ele não recebe mais envios." };
}

export async function aprovarSolicitacao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["unidadeId"] as const);
  const r = aprovacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("aprovar_solicitacao_cadastro", { p_solicitacao_id: id, p_unidade_id: r.data.unidadeId });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "aprovarSolicitacao"), valores: campos };
  revalidatePath("/painel/secretaria", "layout");
  revalidatePath("/painel/membros");
  redirect(`/painel/membros/${String(data)}`);
}

export async function recusarSolicitacao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = recusaSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("recusar_solicitacao_cadastro", { p_solicitacao_id: id, p_motivo: r.data.motivo });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "recusarSolicitacao"), valores: campos };
  revalidatePath("/painel/secretaria", "layout");
  return { tipo: "sucesso", mensagem: "Solicitação recusada. O motivo ficou registrado." };
}
