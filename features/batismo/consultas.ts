import "server-only";

import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Leituras do batismo, com a sessão do usuário (RLS): celebrações a partir de
 * consulta; inscrições (dados pessoais, inclusive de menores) só para quem edita.
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type SituacaoInscricao = "pendente" | "aprovada" | "recusada" | "batizada" | "desistiu";

export type Inscricao = {
  id: string;
  link_id: string;
  unidade_id: string;
  nome: string;
  data_nascimento: string;
  cpf: string | null;
  email: string | null;
  telefone: string | null;
  relacao_com_igreja: "membro" | "frequenta" | "visitante";
  mensagem: string | null;
  responsavel_nome: string | null;
  responsavel_telefone: string | null;
  consentimento_em: string;
  consentimento_versao: string;
  consentimento_por: "titular" | "responsavel";
  situacao: SituacaoInscricao;
  motivo: string | null;
  analisado_por: string | null;
  analisado_em: string | null;
  preparacao_concluida_em: string | null;
  celebracao_id: string | null;
  batizado_em: string | null;
  registrado_por: string | null;
  registrado_em: string | null;
  membro_id: string | null;
  criado_em: string;
};

export type Celebracao = {
  id: string;
  unidade_id: string;
  data: string;
  horario: string | null;
  local: string | null;
  observacoes: string | null;
  situacao: "agendada" | "realizada" | "cancelada";
  motivo_cancelamento: string | null;
};

export type DuplicidadesInscricao = {
  cpf_de_membro: boolean;
  nome_e_nascimento_de_membro: boolean;
  membro_ja_batizado: boolean;
  outras_inscricoes_abertas: number;
};

export type MembroSugerido = { id: string; nome: string; unidade_id: string; data_batismo: string | null };

const COLUNAS_CELEBRACAO = "id, unidade_id, data, horario, local, observacoes, situacao, motivo_cancelamento";

export async function listarInscricoes(organizacaoId: string, situacao: SituacaoInscricao): Promise<Inscricao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inscricoes_batismo")
    .select("*")
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", situacao)
    .order("criado_em", { ascending: situacao === "pendente" || situacao === "aprovada" })
    .limit(300);
  if (error) falha("as inscrições", error);
  return (data ?? []) as Inscricao[];
}

export async function contarInscricoesPendentes(organizacaoId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("inscricoes_batismo")
    .select("id", { count: "exact", head: true })
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", "pendente");
  if (error) falha("as inscrições pendentes", error);
  return count ?? 0;
}

export async function lerInscricao(organizacaoId: string, id: string): Promise<Inscricao> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("inscricoes_batismo").select("*").eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("a inscrição", error);
  if (!data) notFound();
  return data as Inscricao;
}

export async function listarInscricoesDaCelebracao(celebracaoId: string): Promise<Inscricao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("inscricoes_batismo").select("*").eq("celebracao_id", celebracaoId).order("nome").limit(500);
  if (error) falha("os candidatos da celebração", error);
  return (data ?? []) as Inscricao[];
}

export async function lerDuplicidadesInscricao(id: string): Promise<DuplicidadesInscricao> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("duplicidades_da_inscricao", { p_inscricao_id: id });
  if (error) falha("os possíveis duplicados", error);
  return data as DuplicidadesInscricao;
}

export async function listarCelebracoes(organizacaoId: string, situacao?: Celebracao["situacao"]): Promise<Celebracao[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase.from("celebracoes_batismo").select(COLUNAS_CELEBRACAO).eq("organizacao_id", organizacaoId);
  if (situacao) consulta = consulta.eq("situacao", situacao);
  const { data, error } = await consulta.order("data", { ascending: situacao === "agendada" }).limit(300);
  if (error) falha("as celebrações", error);
  return (data ?? []) as Celebracao[];
}

export async function lerCelebracao(organizacaoId: string, id: string): Promise<Celebracao> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("celebracoes_batismo").select(COLUNAS_CELEBRACAO).eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("a celebração", error);
  if (!data) notFound();
  return data as Celebracao;
}

/**
 * Membros que podem ser o candidato: mesmo CPF, ou mesmo nome (sem diferença de
 * maiúsculas). Só aparecem os que o usuário pode ver (RLS).
 */
export async function membrosSugeridos(organizacaoId: string, i: Inscricao): Promise<MembroSugerido[]> {
  const supabase = await createSupabaseServerClient();
  const ids = new Set<string>();
  if (i.cpf) {
    const { data, error } = await supabase.from("membros_dados_pessoais").select("membro_id").eq("organizacao_id", organizacaoId).eq("cpf", i.cpf);
    if (error) falha("os membros com o mesmo CPF", error);
    for (const d of data ?? []) ids.add(d.membro_id as string);
  }
  const nome = i.nome.trim().replace(/[%_\\]/g, (c) => `\\${c}`);
  const { data: porNome, error: erroNome } = await supabase.from("membros").select("id").eq("organizacao_id", organizacaoId).ilike("nome", nome).limit(20);
  if (erroNome) falha("os membros com o mesmo nome", erroNome);
  for (const m of porNome ?? []) ids.add(m.id as string);
  if (ids.size === 0) return [];

  const { data, error } = await supabase
    .from("membros")
    .select("id, nome, unidade_id, membros_dados_pessoais(data_batismo)")
    .in("id", [...ids])
    .order("nome");
  if (error) falha("os membros sugeridos", error);
  return (data ?? []).map((m) => {
    const pessoais = m.membros_dados_pessoais as { data_batismo: string | null }[] | { data_batismo: string | null } | null;
    const dados = Array.isArray(pessoais) ? pessoais[0] : pessoais;
    return { id: m.id as string, nome: m.nome as string, unidade_id: m.unidade_id as string, data_batismo: dados?.data_batismo ?? null };
  });
}

/** Nomes de usuários (quem analisou ou registrou). */
export async function nomesDeUsuarios(ids: (string | null)[]): Promise<Map<string, string>> {
  const lista = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (lista.length === 0) return new Map();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("perfis").select("id, nome").in("id", lista);
  return new Map((data ?? []).map((p) => [p.id as string, (p.nome as string) || "usuário"]));
}
