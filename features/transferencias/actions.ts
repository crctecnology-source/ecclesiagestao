"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { motivoSchema, saidaExternaSchema, solicitacaoSchema } from "./schemas";

/**
 * Ações das transferências. Tudo passa pelas funções do banco, que conferem a
 * permissão na unidade de origem (pedir, cancelar, saída) ou de destino
 * (aceitar, recusar). Aqui só se confere o mínimo e se traduz o erro.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const BASE = "/painel/transferencias";

async function exigirEdicao() {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "transferencias", 2) ? contexto : null;
}

function revalidar(membroId?: string) {
  revalidatePath(BASE, "layout");
  revalidatePath("/painel/membros", "layout");
  if (membroId) revalidatePath(`/painel/membros/${membroId}`);
}

export async function solicitarTransferencia(membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  if (!(await exigirEdicao())) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["unidadeDestinoId", "observacao"] as const);
  const r = solicitacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("solicitar_transferencia", {
    p_membro_id: membroId,
    p_unidade_destino_id: r.data.unidadeDestinoId,
    p_observacao: r.data.observacao,
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "solicitarTransferencia"), valores: campos };
  revalidar(membroId);
  redirect(`${BASE}/${data as string}`);
}

export async function registrarSaidaExterna(membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  if (!(await exigirEdicao())) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["destino", "cidade", "data", "observacaoSaida"] as const);
  const r = saidaExternaSchema(hoje()).safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("registrar_saida_externa", {
    p_membro_id: membroId,
    p_destino: r.data.destino,
    p_cidade: r.data.cidade,
    p_data: r.data.data,
    p_observacao: r.data.observacaoSaida,
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "registrarSaidaExterna"), valores: campos };
  revalidar(membroId);
  redirect(`${BASE}/${data as string}`);
}

async function decidir(funcao: string, parametros: Record<string, unknown>, sucesso: string, membroId: string, valores?: Record<string, string>): Promise<EstadoFormulario> {
  if (!(await exigirEdicao())) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc(funcao, parametros);
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, funcao), valores };
  revalidar(membroId);
  return { tipo: "sucesso", mensagem: sucesso };
}

export async function aceitarTransferencia(id: string, membroId: string): Promise<EstadoFormulario> {
  return decidir("aceitar_transferencia", { p_id: id }, "Transferência aceita. O membro agora é desta unidade.", membroId);
}

export async function cancelarTransferencia(id: string, membroId: string): Promise<EstadoFormulario> {
  return decidir("cancelar_transferencia", { p_id: id }, "Pedido de transferência cancelado.", membroId);
}

export async function recusarTransferencia(id: string, membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  return decidir("recusar_transferencia", { p_id: id, p_motivo: r.data.motivo }, "Transferência recusada. O membro continua na unidade de origem.", membroId, campos);
}
