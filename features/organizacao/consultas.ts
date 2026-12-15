import "server-only";

import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Leituras da estrutura organizacional. Sempre com a sessão do usuário:
 * a RLS devolve só o que ele pode ver. O filtro por organização ativa
 * evita misturar organizações para quem participa de mais de uma.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type Denominacao = { id: string; nome: string; sigla: string | null; situacao: string };
export type PessoaJuridica = {
  id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  matriz: boolean;
  raiz: string;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  situacao: string;
};
export type Igreja = { id: string; nome: string; denominacao_id: string | null; situacao: string };
export type Unidade = {
  id: string;
  igreja_id: string;
  tipo: string;
  unidade_superior_id: string | null;
  pessoa_juridica_id: string | null;
  nome: string;
  email: string | null;
  telefone: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  situacao: string;
};

export async function lerOrganizacao(organizacaoId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organizacoes")
    .select("id, nome, tipo, situacao, criado_em")
    .eq("id", organizacaoId)
    .maybeSingle();
  if (error) falha("a organização", error);
  if (!data) notFound();
  return data;
}

export async function listarDenominacoes(organizacaoId: string): Promise<Denominacao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("denominacoes")
    .select("id, nome, sigla, situacao")
    .eq("organizacao_id", organizacaoId)
    .order("nome");
  if (error) falha("as denominações", error);
  return data ?? [];
}

const COLUNAS_PJ = "id, cnpj, razao_social, nome_fantasia, matriz, raiz, cep, logradouro, numero, complemento, bairro, cidade, uf, situacao";

export async function listarPessoasJuridicas(organizacaoId: string): Promise<PessoaJuridica[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("pessoas_juridicas")
    .select(COLUNAS_PJ)
    .eq("organizacao_id", organizacaoId)
    .order("raiz")
    .order("matriz", { ascending: false })
    .order("cnpj");
  if (error) falha("os CNPJs", error);
  return data ?? [];
}

export async function lerPessoaJuridica(organizacaoId: string, id: string): Promise<PessoaJuridica> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("pessoas_juridicas")
    .select(COLUNAS_PJ)
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("o CNPJ", error);
  if (!data) notFound();
  return data;
}

export async function listarIgrejas(organizacaoId: string): Promise<Igreja[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("igrejas")
    .select("id, nome, denominacao_id, situacao")
    .eq("organizacao_id", organizacaoId)
    .order("nome");
  if (error) falha("as igrejas", error);
  return data ?? [];
}

const COLUNAS_UNIDADE =
  "id, igreja_id, tipo, unidade_superior_id, pessoa_juridica_id, nome, email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, situacao";

export async function listarUnidades(organizacaoId: string): Promise<Unidade[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("unidades")
    .select(COLUNAS_UNIDADE)
    .eq("organizacao_id", organizacaoId)
    .order("nome");
  if (error) falha("as unidades", error);
  return data ?? [];
}

export async function lerUnidade(organizacaoId: string, id: string): Promise<Unidade> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("unidades")
    .select(COLUNAS_UNIDADE)
    .eq("organizacao_id", organizacaoId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha("a unidade", error);
  if (!data) notFound();
  return data;
}

/** Igrejas que o usuário administra (pode criar unidades nelas). */
export async function igrejasAdministradas(organizacaoId: string, adminOrganizacao: boolean): Promise<string[]> {
  const igrejas = await listarIgrejas(organizacaoId);
  if (adminOrganizacao) return igrejas.map((i) => i.id);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("minhas_igrejas_administradas", { p_organizacao_id: organizacaoId });
  if (error) falha("as igrejas administradas", error);
  return ((data ?? []) as { igreja_id: string }[]).map((l) => l.igreja_id);
}

/** Nível do usuário no módulo organizacional, por unidade (para mostrar "Editar"). */
export async function unidadesEditaveis(organizacaoId: string): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("minhas_unidades_com_nivel", {
    p_organizacao_id: organizacaoId,
    p_modulo: "organizacional",
    p_nivel_minimo: 2,
  });
  if (error) falha("as permissões por unidade", error);
  return new Set(((data ?? []) as { unidade_id: string }[]).map((l) => l.unidade_id));
}
