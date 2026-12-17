import "server-only";

import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SituacaoTransferencia } from "./schemas";

/**
 * Leituras das transferências, sempre com a sessão do usuário: a RLS devolve
 * só as que têm origem ou destino numa unidade em que ele consulta transferências.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type Transferencia = {
  id: string;
  membro_id: string;
  tipo: "interna" | "externa";
  unidade_origem_id: string;
  unidade_destino_id: string | null;
  destino_externo: string | null;
  cidade_destino: string | null;
  nome_membro: string;
  observacao: string | null;
  situacao: SituacaoTransferencia;
  data_transferencia: string | null;
  motivo_recusa: string | null;
  decidido_por: string | null;
  decidido_em: string | null;
  criado_em: string;
  criado_por: string | null;
};

export type DadosParaDecidir = { nome: string; data_nascimento: string | null; data_batismo: string | null; membro_desde: string | null; situacao: string };
export type UnidadeDaOrganizacao = { id: string; nome: string; igreja: string };

const COLUNAS =
  "id, membro_id, tipo, unidade_origem_id, unidade_destino_id, destino_externo, cidade_destino, nome_membro, observacao, situacao, data_transferencia, motivo_recusa, decidido_por, decidido_em, criado_em, criado_por";

export const LIMITE_LISTA_TRANSFERENCIAS = 500;

export async function listarTransferencias(organizacaoId: string, situacao: SituacaoTransferencia): Promise<Transferencia[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transferencias_membros")
    .select(COLUNAS)
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", situacao)
    .order("criado_em", { ascending: false })
    .limit(LIMITE_LISTA_TRANSFERENCIAS);
  if (error) falha("as transferências", error);
  return (data ?? []) as Transferencia[];
}

export async function lerTransferencia(organizacaoId: string, id: string): Promise<Transferencia> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("transferencias_membros").select(COLUNAS).eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("a transferência", error);
  if (!data) notFound();
  return data as Transferencia;
}

export async function transferenciasDoMembro(membroId: string): Promise<Transferencia[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("transferencias_membros").select(COLUNAS).eq("membro_id", membroId).order("criado_em", { ascending: false });
  if (error) falha("as transferências do membro", error);
  return (data ?? []) as Transferencia[];
}

/** Unidades ativas da organização (nome e igreja), para o destino e para mostrar o outro lado. */
export async function unidadesDaOrganizacao(organizacaoId: string): Promise<UnidadeDaOrganizacao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("unidades_para_transferencia", { p_organizacao_id: organizacaoId });
  if (error) falha("as unidades", error);
  return (data ?? []) as UnidadeDaOrganizacao[];
}

/** Dados básicos para decidir; null se o pedido não está pendente ou sem edição. */
export async function dadosParaDecidir(id: string): Promise<DadosParaDecidir | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("dados_para_transferencia", { p_id: id });
  if (error) falha("os dados do membro", error);
  return ((data ?? []) as DadosParaDecidir[])[0] ?? null;
}
