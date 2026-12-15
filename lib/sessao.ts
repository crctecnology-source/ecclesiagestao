import "server-only";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MODULOS, type MapaPermissoes, type Modulo, type Nivel, nomeDoPapel, pode } from "@/lib/permissoes";

/** Cookie com a organização ativa (só guarda a preferência; o acesso é conferido sempre). */
export const COOKIE_ORGANIZACAO = "eclesia_organizacao";

export const opcoesCookieOrganizacao = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

export type OrganizacaoDoUsuario = { id: string; nome: string; papel: string; papelNome: string };

export type ContextoSessao = {
  usuario: { id: string; nome: string; email: string; iniciais: string };
  adminPlataforma: boolean;
  organizacoes: OrganizacaoDoUsuario[];
  organizacao: (OrganizacaoDoUsuario & { permissoes: MapaPermissoes; adminOrganizacao: boolean }) | null;
};

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (primeira + ultima).toUpperCase();
}

/**
 * Contexto da sessão: usuário logado, organizações e organização ativa com permissões.
 * ÚNICO ponto que informa isso para a aplicação. Tudo é lido com a sessão do
 * usuário, então a RLS só devolve o que ele pode ver.
 * Lê cookies: quem chamar precisa estar dentro de <Suspense>.
 */
export const obterContexto = cache(async (): Promise<ContextoSessao | null> => {
  const supabase = await createSupabaseServerClient();

  // getClaims valida o token (assinatura e validade), diferente de getSession.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return null;
  const usuarioId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "";

  const [perfilRes, adminRes, vinculosRes] = await Promise.all([
    supabase.from("perfis").select("nome").eq("id", usuarioId).maybeSingle(),
    supabase.from("administradores_plataforma").select("ativo").eq("usuario_id", usuarioId).maybeSingle(),
    supabase
      .from("organizacao_usuarios")
      .select("papel, organizacao:organizacoes!inner(id, nome, situacao)")
      .eq("usuario_id", usuarioId)
      .eq("situacao", "ativo"),
  ]);
  if (perfilRes.error) throw new Error(`Falha ao ler o perfil: ${perfilRes.error.message}`);
  if (adminRes.error) throw new Error(`Falha ao ler o acesso de plataforma: ${adminRes.error.message}`);
  if (vinculosRes.error) throw new Error(`Falha ao ler as organizações: ${vinculosRes.error.message}`);

  const nome = perfilRes.data?.nome ?? (email.split("@")[0] || "Usuário");
  type VinculoLido = { papel: string; organizacao: { id: string; nome: string; situacao: string } };
  const organizacoes: OrganizacaoDoUsuario[] = ((vinculosRes.data ?? []) as unknown as VinculoLido[])
    .filter((v) => v.organizacao.situacao === "ativa")
    .map((v) => ({ id: v.organizacao.id, nome: v.organizacao.nome, papel: v.papel, papelNome: nomeDoPapel(v.papel) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const preferida = (await cookies()).get(COOKIE_ORGANIZACAO)?.value;
  const ativa = organizacoes.find((o) => o.id === preferida) ?? organizacoes[0] ?? null;

  let organizacao: ContextoSessao["organizacao"] = null;
  if (ativa) {
    const { data, error } = await supabase.rpc("minhas_permissoes", { p_organizacao_id: ativa.id });
    if (error) throw new Error(`Falha ao ler as permissões: ${error.message}`);
    const permissoes: MapaPermissoes = {};
    for (const linha of (data ?? []) as { modulo: string; nivel: number }[]) {
      if ((MODULOS as readonly string[]).includes(linha.modulo)) permissoes[linha.modulo as Modulo] = linha.nivel as Nivel;
    }
    organizacao = { ...ativa, permissoes, adminOrganizacao: ativa.papel === "admin_organizacao" };
  }

  return {
    usuario: { id: usuarioId, nome, email, iniciais: iniciais(nome) },
    adminPlataforma: Boolean(adminRes.data?.ativo),
    organizacoes,
    organizacao,
  };
});

/** Exige login; sem sessão, vai para a tela de entrada. */
export async function exigirSessao(): Promise<ContextoSessao> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/entrar");
  return contexto;
}

export type ContextoComOrganizacao = ContextoSessao & { organizacao: NonNullable<ContextoSessao["organizacao"]> };

/** Exige login e uma organização ativa. */
export async function exigirOrganizacao(): Promise<ContextoComOrganizacao> {
  const contexto = await exigirSessao();
  if (!contexto.organizacao) redirect(contexto.adminPlataforma ? "/plataforma" : "/sem-acesso");
  return contexto as ContextoComOrganizacao;
}

/** Exige um nível mínimo num módulo; sem permissão, a tela "não existe". */
export async function exigirPermissao(modulo: Modulo, minimo: Nivel): Promise<ContextoComOrganizacao> {
  const contexto = await exigirOrganizacao();
  if (!pode(contexto.organizacao.permissoes, modulo, minimo)) notFound();
  return contexto;
}

export async function exigirAdminOrganizacao(): Promise<ContextoComOrganizacao> {
  const contexto = await exigirOrganizacao();
  if (!contexto.organizacao.adminOrganizacao) notFound();
  return contexto;
}

/** Exige administrador da plataforma. Para os demais, a área "não existe". */
export async function exigirAdminPlataforma(): Promise<ContextoSessao> {
  const contexto = await exigirSessao();
  if (!contexto.adminPlataforma) notFound();
  return contexto;
}
