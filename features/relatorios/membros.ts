import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FiltrosMembros } from "./filtros";

/**
 * Relatório de membros. As funções do banco devolvem só as unidades em que o
 * usuário tem Relatórios e consulta em Membros; as listas com nomes, só onde ele
 * edita membros.
 */

export type ResumoUnidade = {
  unidade_id: string;
  unidade: string;
  igreja: string;
  ativos: number;
  inativos: number;
  transferidos: number;
  entradas: number;
  saidas: number;
  recebidos: number;
  enviados: number;
  batizados: number;
};
export type FuncaoUnidade = { unidade_id: string; unidade: string; funcao: string; total: number };
export type LinhaLista = { unidade: string; nome: string; data: string; detalhe: string | null };
export type ListaMembros = "aniversariantes" | "entradas" | "saidas";

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export async function resumoDosMembros(organizacaoId: string, f: FiltrosMembros): Promise<ResumoUnidade[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("relatorio_membros_resumo", { p_organizacao_id: organizacaoId, p_inicio: f.inicio, p_fim: f.fim });
  if (error) falha("o resumo de membros", error);
  return (data ?? []) as ResumoUnidade[];
}

export async function funcoesDosMembros(organizacaoId: string): Promise<FuncaoUnidade[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("relatorio_membros_funcoes", { p_organizacao_id: organizacaoId });
  if (error) falha("as funções ministeriais", error);
  return (data ?? []) as FuncaoUnidade[];
}

export async function listaDeMembros(organizacaoId: string, lista: ListaMembros, f: FiltrosMembros): Promise<LinhaLista[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("relatorio_membros_lista", {
    p_organizacao_id: organizacaoId,
    p_lista: lista,
    p_inicio: f.inicio,
    p_fim: f.fim,
    p_mes: f.mes,
  });
  if (error) falha("a lista de membros", error);
  return (data ?? []) as LinhaLista[];
}

export const COLUNAS_RESUMO: { titulo: string; campo: keyof ResumoUnidade }[] = [
  { titulo: "Ativos", campo: "ativos" },
  { titulo: "Inativos", campo: "inativos" },
  { titulo: "Transferidos", campo: "transferidos" },
  { titulo: "Entradas", campo: "entradas" },
  { titulo: "Saídas", campo: "saidas" },
  { titulo: "Recebidos de outra unidade", campo: "recebidos" },
  { titulo: "Enviados a outra unidade", campo: "enviados" },
  { titulo: "Batizados", campo: "batizados" },
];
