import "server-only";

import { notFound } from "next/navigation";
import { decimalParaCentavos } from "@/lib/dinheiro";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Leituras do módulo financeiro, sempre com a sessão do usuário: a RLS devolve
 * só o que ele pode ver. Valores chegam como texto e viram centavos inteiros.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type Categoria = { id: string; tipo: "receita" | "despesa"; nome: string; situacao: string };
export type Conta = {
  id: string;
  pessoa_juridica_id: string;
  nome: string;
  tipo: string;
  banco: string | null;
  agencia: string | null;
  numero_conta: string | null;
  saldoInicial: number;
  data_saldo_inicial: string;
  situacao: string;
};
export type Lancamento = {
  id: string;
  unidade_id: string;
  pessoa_juridica_id: string;
  conta_id: string;
  categoria_id: string;
  tipo: "receita" | "despesa";
  data: string;
  descricao: string;
  valor: number;
  forma_pagamento: string | null;
  documento: string | null;
  observacao: string | null;
  situacao: "ativo" | "cancelado";
  motivo_cancelamento: string | null;
  cancelado_em: string | null;
  criado_em: string;
};
export type Anexo = { id: string; nome_arquivo: string; tipo_mime: string; tamanho: number; situacao: string; criado_em: string };
export type Fechamento = {
  id: string;
  pessoa_juridica_id: string;
  competencia: string;
  situacao: "fechado" | "reaberto";
  motivo_reabertura: string | null;
  criado_em: string;
  reaberto_em: string | null;
};

export async function listarCategorias(organizacaoId: string): Promise<Categoria[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("categorias_financeiras")
    .select("id, tipo, nome, situacao")
    .eq("organizacao_id", organizacaoId)
    .order("tipo", { ascending: false })
    .order("nome");
  if (error) falha("as categorias", error);
  return (data ?? []) as Categoria[];
}

export async function lerCategoria(organizacaoId: string, id: string): Promise<Categoria> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("categorias_financeiras")
    .select("id, tipo, nome, situacao")
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("a categoria", error);
  if (!data) notFound();
  return data as Categoria;
}

const COLUNAS_CONTA =
  "id, pessoa_juridica_id, nome, tipo, banco, agencia, numero_conta, saldo_inicial::text, data_saldo_inicial, situacao";
type ContaLida = Omit<Conta, "saldoInicial"> & { saldo_inicial: string };
const paraConta = ({ saldo_inicial, ...resto }: ContaLida): Conta => ({ ...resto, saldoInicial: decimalParaCentavos(saldo_inicial) });

export async function listarContas(organizacaoId: string): Promise<Conta[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("contas_financeiras")
    .select(COLUNAS_CONTA)
    .eq("organizacao_id", organizacaoId)
    .order("nome");
  if (error) falha("as contas", error);
  return ((data ?? []) as unknown as ContaLida[]).map(paraConta);
}

export async function lerConta(organizacaoId: string, id: string): Promise<Conta> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("contas_financeiras")
    .select(COLUNAS_CONTA)
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("a conta", error);
  if (!data) notFound();
  return paraConta(data as unknown as ContaLida);
}

const COLUNAS_LANCAMENTO =
  "id, unidade_id, pessoa_juridica_id, conta_id, categoria_id, tipo, data, descricao, valor::text, forma_pagamento, documento, observacao, situacao, motivo_cancelamento, cancelado_em, criado_em";
type LancamentoLido = Omit<Lancamento, "valor"> & { valor: string };
const paraLancamento = ({ valor, ...resto }: LancamentoLido): Lancamento => ({ ...resto, valor: decimalParaCentavos(valor) });

export const LIMITE_LISTA_LANCAMENTOS = 500;

export async function listarLancamentos(
  organizacaoId: string,
  filtro: { inicio: string; fim: string; unidadeId?: string; tipo?: string; contaId?: string },
): Promise<Lancamento[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase
    .from("lancamentos")
    .select(COLUNAS_LANCAMENTO)
    .eq("organizacao_id", organizacaoId)
    .gte("data", filtro.inicio)
    .lte("data", filtro.fim);
  if (filtro.unidadeId) consulta = consulta.eq("unidade_id", filtro.unidadeId);
  if (filtro.tipo) consulta = consulta.eq("tipo", filtro.tipo);
  if (filtro.contaId) consulta = consulta.eq("conta_id", filtro.contaId);
  const { data, error } = await consulta
    .order("data", { ascending: false })
    .order("criado_em", { ascending: false })
    .limit(LIMITE_LISTA_LANCAMENTOS);
  if (error) falha("os lançamentos", error);
  return ((data ?? []) as unknown as LancamentoLido[]).map(paraLancamento);
}

export async function lerLancamento(organizacaoId: string, id: string): Promise<Lancamento> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lancamentos")
    .select(COLUNAS_LANCAMENTO)
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("o lançamento", error);
  if (!data) notFound();
  return paraLancamento(data as unknown as LancamentoLido);
}

export async function listarAnexos(lancamentoId: string): Promise<Anexo[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lancamento_anexos")
    .select("id, nome_arquivo, tipo_mime, tamanho, situacao, criado_em")
    .eq("lancamento_id", lancamentoId)
    .eq("situacao", "ativo")
    .order("criado_em");
  if (error) falha("os comprovantes", error);
  return data ?? [];
}

export async function listarFechamentos(organizacaoId: string): Promise<Fechamento[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("fechamentos_mensais")
    .select("id, pessoa_juridica_id, competencia, situacao, motivo_reabertura, criado_em, reaberto_em")
    .eq("organizacao_id", organizacaoId)
    .order("competencia", { ascending: false })
    .order("criado_em", { ascending: false })
    .limit(240);
  if (error) falha("os fechamentos", error);
  return (data ?? []) as Fechamento[];
}

/** Meses fechados, como "CNPJ|AAAA-MM-01", para marcar lançamentos travados. */
export function mesesFechados(fechamentos: Fechamento[]): Set<string> {
  return new Set(fechamentos.filter((f) => f.situacao === "fechado").map((f) => `${f.pessoa_juridica_id}|${f.competencia}`));
}

export function mesDaData(data: string): string {
  return `${data.slice(0, 7)}-01`;
}

export type LinhaResumo = { pessoa_juridica_id: string; unidade_id: string; categoria_id: string; tipo: "receita" | "despesa"; total: number; quantidade: number };

export async function resumoFinanceiro(organizacaoId: string, inicio: string, fim: string): Promise<LinhaResumo[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("resumo_financeiro", { p_organizacao_id: organizacaoId, p_inicio: inicio, p_fim: fim });
  if (error) falha("o resumo financeiro", error);
  return ((data ?? []) as (Omit<LinhaResumo, "total" | "quantidade"> & { total: string; quantidade: number | string })[]).map((l) => ({
    ...l,
    total: decimalParaCentavos(l.total),
    quantidade: Number(l.quantidade),
  }));
}

export async function saldosDasContas(organizacaoId: string, ate: string): Promise<Map<string, number>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("saldos_contas", { p_organizacao_id: organizacaoId, p_ate: ate });
  if (error) falha("os saldos", error);
  return new Map(((data ?? []) as { conta_id: string; saldo: string }[]).map((l) => [l.conta_id, decimalParaCentavos(l.saldo)]));
}

/** CNPJs em que o usuário tem pelo menos o nível pedido no financeiro. */
export async function cnpjsComNivel(organizacaoId: string, nivelMinimo: number): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("meus_cnpjs_com_nivel", {
    p_organizacao_id: organizacaoId,
    p_modulo: "financeiro",
    p_nivel_minimo: nivelMinimo,
  });
  if (error) falha("as permissões por CNPJ", error);
  return new Set(((data ?? []) as { pessoa_juridica_id: string }[]).map((l) => l.pessoa_juridica_id));
}

/** Unidades em que o usuário tem pelo menos o nível pedido no financeiro. */
export async function unidadesComNivel(organizacaoId: string, nivelMinimo: number): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("minhas_unidades_com_nivel", {
    p_organizacao_id: organizacaoId,
    p_modulo: "financeiro",
    p_nivel_minimo: nivelMinimo,
  });
  if (error) falha("as permissões por unidade", error);
  return new Set(((data ?? []) as { unidade_id: string }[]).map((l) => l.unidade_id));
}
