import "server-only";

import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Leituras do módulo de membros, sempre com a sessão do usuário: a RLS devolve
 * só o que ele pode ver. Dados pessoais, família e histórico só voltam para
 * quem tem edição (nível 2) ou mais na unidade do membro.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type Membro = { id: string; unidade_id: string; nome: string; membro_desde: string | null; situacao: "ativo" | "inativo" | "transferido" };
export type DadosPessoais = {
  data_nascimento: string | null;
  sexo: string | null;
  estado_civil: string | null;
  cpf: string | null;
  email: string | null;
  telefone: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  data_batismo: string | null;
  igreja_anterior: string | null;
  observacoes: string | null;
};
export type Familiar = { id: string; parentesco: string; nome: string; data_nascimento: string | null };
export type FuncaoMinisterial = { id: string; nome: string; situacao: string };
export type FuncaoDoMembro = { id: string; membro_id: string; funcao_id: string; data_inicio: string | null; data_fim: string | null };
export type MudancaDeSituacao = { id: string; situacao_anterior: string; situacao_nova: string; motivo: string | null; criado_em: string; criado_por: string | null };

export const LIMITE_LISTA_MEMBROS = 500;

/** Texto de busca seguro para o filtro "contém" (sem curingas do SQL). */
export function textoDeBusca(valor: unknown): string {
  return typeof valor === "string" ? valor.replace(/[%_\\,()*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

export async function listarMembros(
  organizacaoId: string,
  filtro: { unidadeId?: string; situacao?: string; busca?: string } = {},
): Promise<Membro[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase.from("membros").select("id, unidade_id, nome, membro_desde, situacao").eq("organizacao_id", organizacaoId);
  if (filtro.unidadeId) consulta = consulta.eq("unidade_id", filtro.unidadeId);
  if (filtro.situacao) consulta = consulta.eq("situacao", filtro.situacao);
  if (filtro.busca) consulta = consulta.ilike("nome", `%${filtro.busca}%`);
  const { data, error } = await consulta.order("nome").limit(LIMITE_LISTA_MEMBROS);
  if (error) falha("os membros", error);
  return (data ?? []) as Membro[];
}

/** Quantos membros ativos e inativos o usuário vê (para os totais da lista). */
export async function contarMembros(organizacaoId: string): Promise<{ ativo: number; inativo: number }> {
  const supabase = await createSupabaseServerClient();
  const contar = async (situacao: string) => {
    const { count, error } = await supabase
      .from("membros")
      .select("id", { count: "exact", head: true })
      .eq("organizacao_id", organizacaoId)
      .eq("situacao", situacao);
    if (error) falha("os totais de membros", error);
    return count ?? 0;
  };
  const [ativo, inativo] = await Promise.all([contar("ativo"), contar("inativo")]);
  return { ativo, inativo };
}

export async function lerMembro(organizacaoId: string, id: string): Promise<Membro> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros")
    .select("id, unidade_id, nome, membro_desde, situacao")
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("o membro", error);
  if (!data) notFound();
  return data as Membro;
}

/** Dados pessoais; null quando o usuário não tem edição na unidade (ou ainda não há). */
export async function lerDadosPessoais(membroId: string): Promise<DadosPessoais | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros_dados_pessoais")
    .select(
      "data_nascimento, sexo, estado_civil, cpf, email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, data_batismo, igreja_anterior, observacoes",
    )
    .eq("membro_id", membroId)
    .maybeSingle();
  if (error) falha("os dados pessoais", error);
  return data;
}

export async function listarFamiliares(membroId: string): Promise<Familiar[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros_familiares")
    .select("id, parentesco, nome, data_nascimento")
    .eq("membro_id", membroId)
    .eq("situacao", "ativo")
    .order("criado_em");
  if (error) falha("os familiares", error);
  return data ?? [];
}

export async function listarHistoricoDeSituacao(membroId: string): Promise<MudancaDeSituacao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros_situacoes")
    .select("id, situacao_anterior, situacao_nova, motivo, criado_em, criado_por")
    .eq("membro_id", membroId)
    .order("criado_em", { ascending: false });
  if (error) falha("o histórico de situação", error);
  return data ?? [];
}

export async function listarFuncoesMinisteriais(organizacaoId: string): Promise<FuncaoMinisterial[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("funcoes_ministeriais")
    .select("id, nome, situacao")
    .eq("organizacao_id", organizacaoId)
    .order("nome");
  if (error) falha("as funções ministeriais", error);
  return data ?? [];
}

export async function lerFuncaoMinisterial(organizacaoId: string, id: string): Promise<FuncaoMinisterial> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("funcoes_ministeriais")
    .select("id, nome, situacao")
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("a função ministerial", error);
  if (!data) notFound();
  return data;
}

/** Funções dos membros visíveis (em exercício, ou todas de um membro). */
export async function listarFuncoesDosMembros(organizacaoId: string, membroId?: string): Promise<FuncaoDoMembro[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase.from("membro_funcoes").select("id, membro_id, funcao_id, data_inicio, data_fim").eq("organizacao_id", organizacaoId);
  consulta = membroId ? consulta.eq("membro_id", membroId) : consulta.is("data_fim", null);
  const { data, error } = await consulta.order("data_inicio", { ascending: false, nullsFirst: false });
  if (error) falha("as funções dos membros", error);
  return data ?? [];
}

/** Unidades em que o usuário tem pelo menos o nível pedido no módulo de membros. */
export async function unidadesComNivelEmMembros(organizacaoId: string, nivelMinimo: number): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("minhas_unidades_com_nivel", {
    p_organizacao_id: organizacaoId,
    p_modulo: "membros",
    p_nivel_minimo: nivelMinimo,
  });
  if (error) falha("as permissões por unidade", error);
  return new Set(((data ?? []) as { unidade_id: string }[]).map((l) => l.unidade_id));
}
