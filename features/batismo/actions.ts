"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  agendamentoSchema,
  celebracaoSchema,
  edicaoCelebracaoSchema,
  lerRegistro,
  motivoSchema,
  preparacaoSchema,
  registroSchema,
} from "./schemas";

/**
 * Ações do batismo. A organização vem sempre da sessão; a permissão é conferida
 * aqui (edição no módulo) e de novo no banco, por unidade, nas funções e na RLS.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const BASE = "/painel/batismo";

async function exigirEdicao() {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "batismo", 2) ? contexto : null;
}

/** Chama uma função do banco e devolve o estado do formulário. */
async function executar(
  funcao: string,
  parametros: Record<string, unknown>,
  sucesso: string,
  valores?: Record<string, string>,
): Promise<EstadoFormulario> {
  if (!(await exigirEdicao())) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc(funcao, parametros);
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, funcao), valores };
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: sucesso };
}

export async function aprovarInscricao(id: string): Promise<EstadoFormulario> {
  return executar("aprovar_inscricao_batismo", { p_inscricao_id: id }, "Inscrição aprovada. Agora registre a preparação e agende a celebração.");
}

export async function recusarInscricao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return executar("recusar_inscricao_batismo", { p_inscricao_id: id, p_motivo: r.data.motivo }, "Inscrição recusada. O motivo ficou registrado.", campos);
}

export async function desistirInscricao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return executar("desistir_inscricao_batismo", { p_inscricao_id: id, p_motivo: r.data.motivo }, "Desistência registrada.", campos);
}

export async function registrarPreparacao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["data"] as const);
  const r = preparacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return executar("registrar_preparacao_batismo", { p_inscricao_id: id, p_data: r.data.data }, "Preparação registrada.", campos);
}

export async function desfazerPreparacao(id: string): Promise<EstadoFormulario> {
  return executar("registrar_preparacao_batismo", { p_inscricao_id: id, p_data: null }, "A preparação voltou a constar como não concluída.");
}

export async function agendarInscricao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["celebracaoId"] as const);
  const r = agendamentoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return executar("agendar_inscricao_batismo", { p_inscricao_id: id, p_celebracao_id: r.data.celebracaoId }, "Candidato agendado na celebração.", campos);
}

export async function desagendarInscricao(id: string): Promise<EstadoFormulario> {
  return executar("agendar_inscricao_batismo", { p_inscricao_id: id, p_celebracao_id: null }, "Candidato retirado da celebração.");
}

export async function registrarBatismo(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["cadastro"] as const);
  const r = registroSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const { membroId, unidadeId } = lerRegistro(r.data.cadastro);
  const estado = await executar(
    "registrar_batismo",
    { p_inscricao_id: id, p_membro_id: membroId, p_criar_na_unidade: unidadeId },
    membroId ? "Batismo registrado. A data foi para a ficha do membro." : unidadeId ? "Batismo registrado e membro criado." : "Batismo registrado.",
    campos,
  );
  if (estado.tipo === "sucesso") revalidatePath("/painel/membros");
  return estado;
}

export async function criarCelebracao(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirEdicao();
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["unidadeId", "data", "horario", "local", "observacoes"] as const);
  const r = celebracaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("celebracoes_batismo")
    .insert({
      organizacao_id: contexto.organizacao.id,
      unidade_id: r.data.unidadeId,
      data: r.data.data,
      horario: r.data.horario,
      local: r.data.local,
      observacoes: r.data.observacoes,
    })
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "criarCelebracao"), valores: campos };
  if (!data?.length) return { tipo: "erro", mensagem: "Sem permissão para criar celebrações nesta unidade.", valores: campos };
  revalidatePath(BASE, "layout");
  redirect(`${BASE}/celebracoes/${data[0].id}`);
}

export async function editarCelebracao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirEdicao();
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["data", "horario", "local", "observacoes"] as const);
  const r = edicaoCelebracaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("celebracoes_batismo")
    .update({ data: r.data.data, horario: r.data.horario, local: r.data.local, observacoes: r.data.observacoes })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "editarCelebracao"), valores: campos };
  if (!data?.length) return { tipo: "erro", mensagem: "Celebração não encontrada ou sem permissão para alterá-la.", valores: campos };
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: "Celebração atualizada." };
}

export async function encerrarCelebracao(id: string): Promise<EstadoFormulario> {
  return executar("encerrar_celebracao_batismo", { p_celebracao_id: id }, "Celebração encerrada. Quem ficou sem registro voltou a aguardar uma próxima celebração.");
}

export async function cancelarCelebracao(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return executar("cancelar_celebracao_batismo", { p_celebracao_id: id, p_motivo: r.data.motivo }, "Celebração cancelada. Os candidatos voltaram a aguardar.", campos);
}
