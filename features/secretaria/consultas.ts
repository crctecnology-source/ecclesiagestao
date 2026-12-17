import "server-only";

import { notFound } from "next/navigation";
import type { Modulo } from "@/lib/permissoes";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Finalidade } from "./links";

/**
 * Leituras da secretaria digital, com a sessão do usuário (RLS): links a partir
 * de consulta; solicitações (dados pessoais) só para quem edita na unidade.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type LinkCadastro = {
  id: string;
  unidade_id: string;
  titulo: string;
  codigo: string;
  expira_em: string;
  limite_envios: number | null;
  envios: number;
  situacao: "ativo" | "desativado";
  criado_em: string;
};

export type Solicitacao = {
  id: string;
  link_id: string;
  unidade_id: string;
  nome: string;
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
  mensagem: string | null;
  consentimento_em: string;
  consentimento_versao: string;
  situacao: "pendente" | "aprovada" | "recusada";
  motivo_recusa: string | null;
  analisado_por: string | null;
  analisado_em: string | null;
  membro_id: string | null;
  criado_em: string;
};

export type Duplicidades = {
  cpf_de_membro: boolean;
  email_de_membro: boolean;
  nome_e_nascimento_de_membro: boolean;
  outras_solicitacoes_pendentes: number;
};

const COLUNAS_LINK = "id, unidade_id, titulo, codigo, expira_em, limite_envios, envios, situacao, criado_em";

export async function listarLinks(organizacaoId: string, finalidade: Finalidade): Promise<LinkCadastro[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("links_cadastro")
    .select(COLUNAS_LINK)
    .eq("organizacao_id", organizacaoId)
    .eq("finalidade", finalidade)
    .order("criado_em", { ascending: false })
    .limit(200);
  if (error) falha("os links", error);
  return (data ?? []) as LinkCadastro[];
}

export async function lerLink(organizacaoId: string, id: string, finalidade: Finalidade): Promise<LinkCadastro> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("links_cadastro").select(COLUNAS_LINK).eq("organizacao_id", organizacaoId).eq("finalidade", finalidade).eq("id", id).maybeSingle();
  if (error) falha("o link", error);
  if (!data) notFound();
  return data as LinkCadastro;
}

/** Situação que o público vê (mesma regra do banco). */
export function situacaoDoLink(l: LinkCadastro, agora: number = Date.now()): "aberto" | "expirado" | "esgotado" | "desativado" {
  if (l.situacao !== "ativo") return "desativado";
  if (new Date(l.expira_em).getTime() <= agora) return "expirado";
  if (l.limite_envios !== null && l.envios >= l.limite_envios) return "esgotado";
  return "aberto";
}

export async function listarSolicitacoes(organizacaoId: string, situacao: string): Promise<Solicitacao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("solicitacoes_cadastro")
    .select("*")
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", situacao)
    .order("criado_em", { ascending: situacao === "pendente" })
    .limit(300);
  if (error) falha("as solicitações", error);
  return (data ?? []) as Solicitacao[];
}

export async function contarPendentes(organizacaoId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("solicitacoes_cadastro")
    .select("id", { count: "exact", head: true })
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", "pendente");
  if (error) falha("as solicitações pendentes", error);
  return count ?? 0;
}

export async function lerSolicitacao(organizacaoId: string, id: string): Promise<Solicitacao> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("solicitacoes_cadastro").select("*").eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("a solicitação", error);
  if (!data) notFound();
  return data as Solicitacao;
}

export async function lerDuplicidades(id: string): Promise<Duplicidades> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("duplicidades_da_solicitacao", { p_solicitacao_id: id });
  if (error) falha("os possíveis duplicados", error);
  return data as Duplicidades;
}

/** Unidades em que o usuário tem pelo menos o nível pedido no módulo. */
export async function unidadesComNivel(organizacaoId: string, modulo: Modulo, nivelMinimo: number): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("minhas_unidades_com_nivel", {
    p_organizacao_id: organizacaoId,
    p_modulo: modulo,
    p_nivel_minimo: nivelMinimo,
  });
  if (error) falha("as permissões por unidade", error);
  return new Set(((data ?? []) as { unidade_id: string }[]).map((l) => l.unidade_id));
}

export type LinkPublico = { titulo: string; finalidade: Finalidade; organizacao: string; unidade: string; situacao: "aberto" | "expirado" | "esgotado" | "indisponivel" };

/** Para a página pública (sem login): só o que o banco libera pelo código. */
export async function consultarLinkPublico(codigo: string): Promise<LinkPublico | null> {
  if (!/^[0-9a-f]{64}$/.test(codigo)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("consultar_link_cadastro", { p_codigo: codigo });
  if (error) falha("o link público", error);
  return (data as LinkPublico | null) ?? null;
}
