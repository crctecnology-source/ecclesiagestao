import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Leituras de usuários, acessos e convites (a RLS limita ao que o usuário pode ver). */

export type Acesso = { id: string; vinculo_id: string; igreja_id: string | null; unidade_id: string | null; papel: string | null };
export type Vinculo = {
  id: string;
  papel: string;
  situacao: string;
  usuario: { id: string; nome: string; email: string } | null;
  acessos: Acesso[];
};
export type Convite = {
  id: string;
  email: string;
  papel: string;
  igrejas: string[];
  unidades: string[];
  expira_em: string;
  situacao: string;
};
export type PermissaoIndividual = { id: string; modulo: string; unidade_id: string | null; nivel: number };

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export async function listarVinculos(organizacaoId: string): Promise<Vinculo[]> {
  const supabase = await createSupabaseServerClient();
  const [vinculos, acessos] = await Promise.all([
    supabase
      .from("organizacao_usuarios")
      .select("id, papel, situacao, usuario:perfis!organizacao_usuarios_usuario_id_fkey(id, nome, email)")
      .eq("organizacao_id", organizacaoId),
    supabase.from("acessos_usuario").select("id, vinculo_id, igreja_id, unidade_id, papel").eq("organizacao_id", organizacaoId),
  ]);
  if (vinculos.error) falha("os usuários", vinculos.error);
  if (acessos.error) falha("os acessos", acessos.error);
  const porVinculo = new Map<string, Acesso[]>();
  for (const a of acessos.data ?? []) porVinculo.set(a.vinculo_id, [...(porVinculo.get(a.vinculo_id) ?? []), a]);
  return ((vinculos.data ?? []) as unknown as Omit<Vinculo, "acessos">[])
    .map((v) => ({ ...v, acessos: porVinculo.get(v.id) ?? [] }))
    .sort((a, b) => (a.usuario?.nome ?? "").localeCompare(b.usuario?.nome ?? "", "pt-BR"));
}

export async function listarConvitesPendentes(organizacaoId: string): Promise<Convite[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("convites")
    .select("id, email, papel, igrejas, unidades, expira_em, situacao")
    .eq("organizacao_id", organizacaoId)
    .eq("situacao", "pendente")
    .order("criado_em", { ascending: false });
  if (error) falha("os convites", error);
  return data ?? [];
}

export async function listarPermissoesIndividuais(vinculoId: string): Promise<PermissaoIndividual[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("permissoes_individuais")
    .select("id, modulo, unidade_id, nivel")
    .eq("vinculo_id", vinculoId)
    .order("modulo");
  if (error) falha("as permissões individuais", error);
  return data ?? [];
}
