"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CAMPOS_ENDERECO,
  cnpjEdicaoSchema,
  cnpjSchema,
  denominacaoSchema,
  igrejaSchema,
  organizacaoSchema,
  unidadeEdicaoSchema,
  unidadeSchema,
} from "./schemas";

/**
 * Server Actions da estrutura organizacional.
 * - A organização vem SEMPRE da sessão (nunca do formulário).
 * - A permissão é conferida aqui e de novo pela RLS do banco.
 * - Nada é excluído: registros são inativados pela "situação".
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const NAO_SALVO: EstadoFormulario = {
  tipo: "erro",
  mensagem: "Registro não encontrado ou sem permissão para alterá-lo.",
};

export async function salvarOrganizacao(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["nome"] as const);
  const r = organizacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("organizacoes").update({ nome: r.data.nome }).eq("id", organizacao.id).select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarOrganizacao"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel", "layout");
  return { tipo: "sucesso", mensagem: "Dados da organização salvos." };
}

export async function salvarDenominacao(
  id: string | null,
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["nome", "sigla", "situacao"] as const);
  const r = denominacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const consulta = id
    ? supabase.from("denominacoes").update(r.data).eq("id", id).eq("organizacao_id", organizacao.id).select("id")
    : supabase.from("denominacoes").insert({ ...r.data, organizacao_id: organizacao.id }).select("id");
  const { data, error } = await consulta;
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe uma denominação com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarDenominacao"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/organizacao");
  redirect("/painel/organizacao");
}

function lerEndereco(formData: FormData) {
  return lerCampos(formData, CAMPOS_ENDERECO);
}

export async function salvarCnpj(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = { ...lerCampos(formData, ["cnpj", "razaoSocial", "nomeFantasia", "situacao"] as const), ...lerEndereco(formData) };

  const supabase = await createSupabaseServerClient();
  let resposta;
  if (id) {
    const r = cnpjEdicaoSchema.safeParse(campos);
    if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
    const { razaoSocial, nomeFantasia, ...resto } = r.data;
    resposta = await supabase
      .from("pessoas_juridicas")
      .update({ razao_social: razaoSocial, nome_fantasia: nomeFantasia, ...resto })
      .eq("id", id)
      .eq("organizacao_id", organizacao.id)
      .select("id");
  } else {
    const r = cnpjSchema.safeParse(campos);
    if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
    const { razaoSocial, nomeFantasia, ...resto } = r.data;
    resposta = await supabase
      .from("pessoas_juridicas")
      .insert({ ...resto, razao_social: razaoSocial, nome_fantasia: nomeFantasia, organizacao_id: organizacao.id })
      .select("id");
  }
  const { data, error } = resposta;
  if (error) {
    if (error.code === "23505") return { erros: { cnpj: ["Este CNPJ já está cadastrado nesta organização."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarCnpj"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/cnpjs");
  redirect("/painel/cnpjs");
}

export async function salvarIgreja(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  // Criar: só admin da organização. Editar: admin da organização ou da igreja (a RLS confere).
  if (!id && !organizacao.adminOrganizacao) return SEM_PERMISSAO;
  if (id && !pode(organizacao.permissoes, "organizacional", 2)) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["nome", "denominacaoId", "situacao"] as const);
  const r = igrejaSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const linha = { nome: r.data.nome, denominacao_id: r.data.denominacaoId, situacao: r.data.situacao };
  const supabase = await createSupabaseServerClient();
  const { data, error } = id
    ? await supabase.from("igrejas").update(linha).eq("id", id).eq("organizacao_id", organizacao.id).select("id")
    : await supabase.from("igrejas").insert({ ...linha, organizacao_id: organizacao.id }).select("id");
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe uma igreja com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarIgreja"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/igrejas");
  redirect("/painel/igrejas");
}

export async function salvarUnidade(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!pode(organizacao.permissoes, "organizacional", 2)) return SEM_PERMISSAO;
  const campos = {
    ...lerCampos(formData, ["igrejaId", "tipo", "unidadeSuperiorId", "pessoaJuridicaId", "nome", "email", "telefone", "situacao"] as const),
    ...lerEndereco(formData),
  };
  const r = (id ? unidadeEdicaoSchema : unidadeSchema).safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const { igrejaId, unidadeSuperiorId, pessoaJuridicaId, ...resto } = r.data;
  const linha = { ...resto, unidade_superior_id: unidadeSuperiorId, pessoa_juridica_id: pessoaJuridicaId };
  const supabase = await createSupabaseServerClient();
  const { data, error } = id
    ? await supabase.from("unidades").update(linha).eq("id", id).eq("organizacao_id", organizacao.id).select("id")
    : await supabase.from("unidades").insert({ ...linha, igreja_id: igrejaId, organizacao_id: organizacao.id }).select("id");
  if (error) {
    if (error.code === "23505") {
      const mensagem = /uma_sede/.test(error.message)
        ? "Esta igreja já tem uma sede ativa."
        : "Já existe uma unidade com este nome nesta igreja.";
      return { erros: { [/uma_sede/.test(error.message) ? "tipo" : "nome"]: [mensagem] }, valores: campos };
    }
    if (error.code === "23503") {
      return { erros: { unidadeSuperiorId: ["A unidade superior precisa ser da mesma igreja."] }, valores: campos };
    }
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarUnidade"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/unidades");
  redirect("/painel/unidades");
}
