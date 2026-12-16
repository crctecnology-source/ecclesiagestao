"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode, type Nivel } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CAMPOS_MEMBRO,
  FUNCOES_SUGERIDAS,
  atribuirFuncaoSchema,
  encerrarFuncaoSchema,
  familiarSchema,
  funcaoSchema,
  membroSchema,
  situacaoSchema,
} from "./schemas";

/**
 * Server Actions de membros.
 * - A organização vem SEMPRE da sessão. A permissão é conferida aqui (nível no
 *   módulo) e de novo pela RLS, por unidade do membro.
 * - Nada é excluído: membro é inativado com motivo, familiar é removido da ficha
 *   (fica no histórico) e função é encerrada com data de fim.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const NAO_SALVO: EstadoFormulario = { tipo: "erro", mensagem: "Registro não encontrado ou sem permissão para alterá-lo." };

async function exigirNivel(minimo: Nivel) {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "membros", minimo) ? contexto : null;
}

function atualizarFicha(membroId: string) {
  revalidatePath("/painel/membros");
  revalidatePath(`/painel/membros/${membroId}`);
}

// -----------------------------------------------------------------------------
// Membro (dados básicos + pessoais, numa só transação no banco)
// -----------------------------------------------------------------------------
export async function salvarMembro(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, CAMPOS_MEMBRO);
  const r = membroSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const d = r.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("salvar_membro", {
    p_organizacao_id: contexto.organizacao.id,
    p_membro_id: id,
    p_basico: { unidade_id: d.unidadeId, nome: d.nome, membro_desde: d.membroDesde },
    p_pessoal: {
      data_nascimento: d.dataNascimento,
      sexo: d.sexo,
      estado_civil: d.estadoCivil,
      cpf: d.cpf,
      email: d.email,
      telefone: d.telefone,
      cep: d.cep,
      logradouro: d.logradouro,
      numero: d.numero,
      complemento: d.complemento,
      bairro: d.bairro,
      cidade: d.cidade,
      uf: d.uf,
      data_batismo: d.dataBatismo,
      igreja_anterior: d.igrejaAnterior,
      observacoes: d.observacoes,
    },
  });
  if (error) {
    if (error.code === "23505") return { erros: { cpf: ["Já existe um membro com este CPF na organização."] }, valores: campos };
    if (error.code === "23514" && /batismo/.test(error.message)) {
      return { erros: { dataBatismo: ["A data de batismo não pode ser anterior ao nascimento."] }, valores: campos };
    }
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarMembro"), valores: campos };
  }
  const membroId = String(data);
  atualizarFicha(membroId);
  redirect(`/painel/membros/${membroId}`);
}

export async function alterarSituacao(membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["situacao", "motivo"] as const);
  const r = situacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("alterar_situacao_membro", {
    p_membro_id: membroId,
    p_situacao: r.data.situacao,
    p_motivo: r.data.motivo,
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "alterarSituacao"), valores: campos };
  atualizarFicha(membroId);
  return { tipo: "sucesso", mensagem: r.data.situacao === "inativo" ? "Membro inativado. O motivo ficou no histórico." : "Membro reativado." };
}

// -----------------------------------------------------------------------------
// Familiares
// -----------------------------------------------------------------------------
export async function adicionarFamiliar(membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["parentesco", "nome", "dataNascimento"] as const);
  const r = familiarSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros_familiares")
    .insert({
      organizacao_id: contexto.organizacao.id,
      membro_id: membroId,
      parentesco: r.data.parentesco,
      nome: r.data.nome,
      data_nascimento: r.data.dataNascimento,
    })
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "adicionarFamiliar"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  atualizarFicha(membroId);
  return { tipo: "sucesso", mensagem: "Familiar adicionado." };
}

export async function removerFamiliar(familiarId: string, membroId: string): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membros_familiares")
    .update({ situacao: "removido" })
    .eq("id", familiarId)
    .eq("membro_id", membroId)
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "removerFamiliar") };
  if (!data?.length) return NAO_SALVO;
  atualizarFicha(membroId);
  return { tipo: "sucesso", mensagem: "Familiar removido da ficha." };
}

// -----------------------------------------------------------------------------
// Funções exercidas pelo membro
// -----------------------------------------------------------------------------
export async function atribuirFuncao(membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["funcaoId", "dataInicio"] as const);
  const r = atribuirFuncaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membro_funcoes")
    .insert({ organizacao_id: contexto.organizacao.id, membro_id: membroId, funcao_id: r.data.funcaoId, data_inicio: r.data.dataInicio })
    .select("id");
  if (error) {
    if (error.code === "23505") return { erros: { funcaoId: ["O membro já exerce esta função."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "atribuirFuncao"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  atualizarFicha(membroId);
  return { tipo: "sucesso", mensagem: "Função atribuída." };
}

export async function encerrarFuncao(vinculoId: string, membroId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["dataFim"] as const);
  const r = encerrarFuncaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("membro_funcoes")
    .update({ data_fim: r.data.dataFim })
    .eq("id", vinculoId)
    .eq("membro_id", membroId)
    .is("data_fim", null)
    .select("id");
  if (error) {
    if (error.code === "23514") return { erros: { dataFim: ["A data de fim não pode ser anterior ao início."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "encerrarFuncao"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  atualizarFicha(membroId);
  return { tipo: "sucesso", mensagem: "Função encerrada." };
}

// -----------------------------------------------------------------------------
// Catálogo de funções ministeriais
// -----------------------------------------------------------------------------
export async function salvarFuncaoMinisterial(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, ["nome", "situacao"] as const);
  const r = funcaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = id
    ? await supabase.from("funcoes_ministeriais").update(r.data).eq("id", id).eq("organizacao_id", organizacaoId).select("id")
    : await supabase.from("funcoes_ministeriais").insert({ ...r.data, organizacao_id: organizacaoId }).select("id");
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe uma função com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarFuncaoMinisterial"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/membros", "layout");
  redirect("/painel/membros/funcoes");
}

export async function criarFuncoesSugeridas(): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const supabase = await createSupabaseServerClient();
  const { data: existentes, error: erroLeitura } = await supabase.from("funcoes_ministeriais").select("nome").eq("organizacao_id", organizacaoId);
  if (erroLeitura) return { tipo: "erro", mensagem: mensagemDoErro(erroLeitura, "criarFuncoesSugeridas") };
  const chave = (nome: string) => nome.trim().toLocaleLowerCase("pt-BR");
  const ja = new Set((existentes ?? []).map((f) => chave(f.nome)));
  const novas = FUNCOES_SUGERIDAS.filter((nome) => !ja.has(chave(nome))).map((nome) => ({ nome, organizacao_id: organizacaoId }));
  if (novas.length) {
    const { error } = await supabase.from("funcoes_ministeriais").insert(novas);
    if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "criarFuncoesSugeridas") };
  }
  revalidatePath("/painel/membros", "layout");
  return { tipo: "sucesso", mensagem: novas.length ? `${novas.length} funções criadas.` : "Todas as funções sugeridas já existem." };
}
