"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, lerLista, type EstadoFormulario } from "@/lib/formularios";
import { origemDoSite } from "@/lib/origem";
import { pode } from "@/lib/permissoes";
import { COOKIE_ORGANIZACAO, exigirOrganizacao, exigirSessao, opcoesCookieOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { acessoSchema, conviteSchema, permissaoIndividualSchema, vinculoSchema } from "./schemas";

/**
 * Server Actions de usuários e acessos. As regras de hierarquia (quem pode
 * conceder o quê) estão no banco: funções da API e políticas RLS.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };

async function exigirGestorDeUsuarios() {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "usuarios", 3) ? contexto : null;
}

export async function convidar(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirGestorDeUsuarios();
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["email", "papel"] as const);
  const r = conviteSchema.safeParse({ ...campos, igrejas: lerLista(formData, "igrejas"), unidades: lerLista(formData, "unidades") });
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data: token, error } = await supabase.rpc("criar_convite", {
    p_organizacao_id: contexto.organizacao.id,
    p_email: r.data.email,
    p_papel: r.data.papel,
    p_igrejas: r.data.igrejas,
    p_unidades: r.data.unidades,
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "convidar"), valores: campos };

  revalidatePath("/painel/usuarios");
  return {
    tipo: "sucesso",
    mensagem: `Convite criado para ${r.data.email}. Se a pessoa ainda não tiver conta, ela cria uma com este mesmo e-mail ao abrir o link.`,
    dado: `${await origemDoSite()}/convite/${token as string}`,
  };
}

export async function cancelarConvite(conviteId: string): Promise<EstadoFormulario> {
  const contexto = await exigirGestorDeUsuarios();
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancelar_convite", { p_convite_id: conviteId });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "cancelarConvite") };
  revalidatePath("/painel/usuarios");
  return { tipo: "sucesso", mensagem: "Convite cancelado." };
}

export async function alterarVinculo(vinculoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["papel", "situacao"] as const);
  const r = vinculoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("alterar_vinculo", {
    p_vinculo_id: vinculoId,
    p_papel: r.data.papel,
    p_situacao: r.data.situacao,
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "alterarVinculo"), valores: campos };
  revalidatePath("/painel", "layout");
  return { tipo: "sucesso", mensagem: "Papel e situação salvos." };
}

export async function concederAcesso(vinculoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirGestorDeUsuarios();
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["alvo", "papel"] as const);
  const r = acessoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  // Sem .select(): a confirmação vem da política de inserção (RLS).
  const { error } = await supabase.from("acessos_usuario").insert({
    organizacao_id: contexto.organizacao.id,
    vinculo_id: vinculoId,
    igreja_id: r.data.alvo.tipo === "igreja" ? r.data.alvo.id : null,
    unidade_id: r.data.alvo.tipo === "unidade" ? r.data.alvo.id : null,
    papel: r.data.papel,
  });
  if (error) {
    if (error.code === "23505") return { erros: { alvo: ["Este usuário já tem acesso a este item."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "concederAcesso"), valores: campos };
  }
  revalidatePath(`/painel/usuarios/${vinculoId}`);
  return { tipo: "sucesso", mensagem: "Acesso concedido." };
}

export async function removerAcesso(
  vinculoId: string,
  acessoId: string,
): Promise<EstadoFormulario> {
  const contexto = await exigirGestorDeUsuarios();
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { error, count } = await supabase
    .from("acessos_usuario")
    .delete({ count: "exact" })
    .eq("id", acessoId)
    .eq("vinculo_id", vinculoId);
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "removerAcesso") };
  if (!count) return SEM_PERMISSAO;
  revalidatePath(`/painel/usuarios/${vinculoId}`);
  return { tipo: "sucesso", mensagem: "Acesso removido." };
}

export async function salvarPermissaoIndividual(
  vinculoId: string,
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["modulo", "unidadeId", "nivel"] as const);
  const r = permissaoIndividualSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  // Substitui o ajuste anterior do mesmo módulo/unidade (o histórico fica na auditoria).
  let remover = supabase.from("permissoes_individuais").delete().eq("vinculo_id", vinculoId).eq("modulo", r.data.modulo);
  remover = r.data.unidadeId ? remover.eq("unidade_id", r.data.unidadeId) : remover.is("unidade_id", null);
  const { error: erroRemover } = await remover;
  if (erroRemover) return { tipo: "erro", mensagem: mensagemDoErro(erroRemover, "salvarPermissaoIndividual"), valores: campos };

  if (r.data.nivel !== null) {
    const { error } = await supabase.from("permissoes_individuais").insert({
      organizacao_id: organizacao.id,
      vinculo_id: vinculoId,
      modulo: r.data.modulo,
      unidade_id: r.data.unidadeId,
      nivel: r.data.nivel,
    });
    if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarPermissaoIndividual"), valores: campos };
  }
  revalidatePath(`/painel/usuarios/${vinculoId}`);
  return { tipo: "sucesso", mensagem: r.data.nivel === null ? "Ajuste removido: vale o padrão do papel." : "Ajuste salvo." };
}

export async function aceitarConvite(token: string): Promise<EstadoFormulario> {
  await exigirSessao();
  const supabase = await createSupabaseServerClient();
  const { data: organizacaoId, error } = await supabase.rpc("aceitar_convite", { p_token: token });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "aceitarConvite") };
  (await cookies()).set(COOKIE_ORGANIZACAO, String(organizacaoId), opcoesCookieOrganizacao);
  redirect("/painel");
}
