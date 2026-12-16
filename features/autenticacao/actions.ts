"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ERRO_GENERICO } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { origemDoSite } from "@/lib/origem";
import { destinoSeguro } from "@/lib/rotas";
import { COOKIE_ORGANIZACAO, obterContexto, opcoesCookieOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cadastroSchema, contaSchema, entrarSchema, novaSenhaSchema, recuperarSenhaSchema } from "./schemas";

/**
 * Server Actions de acesso. Regras:
 * - Tudo é validado aqui no servidor.
 * - Senhas nunca voltam para a tela nem vão para registros.
 * - Respostas não revelam se um e-mail tem conta.
 */

function traduzirErroDeAcesso(codigo: string | undefined, mensagem: string): string {
  if (codigo === "invalid_credentials" || /invalid login credentials/i.test(mensagem)) return "E-mail ou senha incorretos.";
  if (codigo === "email_not_confirmed" || /email not confirmed/i.test(mensagem)) {
    return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  }
  if (/rate limit/i.test(mensagem) || codigo?.startsWith("over_")) {
    return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
  }
  if (codigo === "weak_password") return "Senha fraca. Use pelo menos 8 caracteres, com letras e números.";
  if (codigo === "same_password") return "A nova senha precisa ser diferente da atual.";
  return ERRO_GENERICO;
}

export async function entrar(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["email", "senha", "proximo"] as const);
  const valores = { email: campos.email };
  const resultado = entrarSchema.safeParse(campos);
  if (!resultado.success) return { erros: errosPorCampo(resultado.error), valores };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: resultado.data.email,
    password: resultado.data.senha,
  });
  if (error) {
    if (error.code !== "invalid_credentials") console.error("[entrar]", error.code, error.message);
    return { tipo: "erro", mensagem: traduzirErroDeAcesso(error.code, error.message), valores };
  }
  redirect(destinoSeguro(campos.proximo));
}

export async function cadastrar(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["nome", "email", "senha", "confirmarSenha", "proximo"] as const);
  const valores = { nome: campos.nome, email: campos.email };
  const resultado = cadastroSchema.safeParse(campos);
  if (!resultado.success) return { erros: errosPorCampo(resultado.error), valores };

  const destino = destinoSeguro(campos.proximo);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: resultado.data.email,
    password: resultado.data.senha,
    options: {
      data: { nome: resultado.data.nome },
      emailRedirectTo: `${await origemDoSite()}/auth/callback?proximo=${encodeURIComponent(destino)}`,
    },
  });
  if (error) {
    console.error("[cadastrar]", error.code, error.message);
    return { tipo: "erro", mensagem: traduzirErroDeAcesso(error.code, error.message), valores };
  }

  // Confirmação de e-mail desligada no Supabase: já entra direto.
  if (data.session) redirect(destino);

  // Mesmo se o e-mail já existir, a resposta é igual (não revela quem tem conta).
  return {
    tipo: "sucesso",
    mensagem: `Enviamos um link de confirmação para ${resultado.data.email}. Abra o e-mail e clique no link para ativar sua conta.`,
  };
}

export async function recuperarSenha(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["email"] as const);
  const resultado = recuperarSenhaSchema.safeParse(campos);
  if (!resultado.success) return { erros: errosPorCampo(resultado.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(resultado.data.email, {
    redirectTo: `${await origemDoSite()}/auth/callback?proximo=/redefinir-senha`,
  });
  if (error) {
    console.error("[recuperarSenha]", error.code, error.message);
    if (/rate limit/i.test(error.message)) {
      return { tipo: "erro", mensagem: traduzirErroDeAcesso(error.code, error.message), valores: campos };
    }
  }
  return {
    tipo: "sucesso",
    mensagem: "Se houver uma conta com este e-mail, você vai receber um link para criar uma nova senha.",
  };
}

export async function redefinirSenha(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["senha", "confirmarSenha"] as const);
  const resultado = novaSenhaSchema.safeParse(campos);
  if (!resultado.success) return { erros: errosPorCampo(resultado.error) };

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/entrar");

  const { error } = await supabase.auth.updateUser({ password: resultado.data.senha });
  if (error) {
    console.error("[redefinirSenha]", error.code, error.message);
    return { tipo: "erro", mensagem: traduzirErroDeAcesso(error.code, error.message) };
  }
  redirect("/painel?senha=alterada");
}

export async function sair(formData?: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_ORGANIZACAO);
  // Campo opcional "proximo": volta para a mesma tela depois do novo login
  // (ex.: o link do convite, ao trocar de conta). Só aceita caminhos internos.
  const proximo = formData?.get("proximo");
  if (typeof proximo === "string" && proximo) {
    redirect(`/entrar?proximo=${encodeURIComponent(destinoSeguro(proximo))}`);
  }
  redirect("/entrar");
}

/** Troca a organização ativa (só aceita organizações com vínculo ativo). */
export async function trocarOrganizacao(formData: FormData): Promise<void> {
  const organizacaoId = String(formData.get("organizacaoId") ?? "");
  const contexto = await obterContexto();
  if (!contexto) redirect("/entrar");
  if (contexto.organizacoes.some((o) => o.id === organizacaoId)) {
    (await cookies()).set(COOKIE_ORGANIZACAO, organizacaoId, opcoesCookieOrganizacao);
  }
  redirect("/painel");
}

export async function salvarConta(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const campos = lerCampos(formData, ["nome", "telefone"] as const);
  const resultado = contaSchema.safeParse(campos);
  if (!resultado.success) return { erros: errosPorCampo(resultado.error), valores: campos };

  const contexto = await obterContexto();
  if (!contexto) redirect("/entrar");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("perfis")
    .update({ nome: resultado.data.nome, telefone: resultado.data.telefone })
    .eq("id", contexto.usuario.id);
  if (error) {
    console.error("[salvarConta]", error.code, error.message);
    return { tipo: "erro", mensagem: ERRO_GENERICO, valores: campos };
  }
  revalidatePath("/painel", "layout");
  return { tipo: "sucesso", mensagem: "Dados salvos." };
}
