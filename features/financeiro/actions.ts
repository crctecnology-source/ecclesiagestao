"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { centavosParaDecimal } from "@/lib/dinheiro";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode, type Nivel } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CATEGORIAS_SUGERIDAS,
  TAMANHO_MAXIMO_COMPROVANTE,
  TIPOS_COMPROVANTE,
  categoriaEdicaoSchema,
  categoriaSchema,
  contaEdicaoSchema,
  contaSchema,
  fechamentoSchema,
  lancamentoSchema,
  motivoSchema,
} from "./schemas";

/**
 * Server Actions do financeiro.
 * - A organização vem SEMPRE da sessão; o CNPJ do lançamento vem da unidade (no banco).
 * - A permissão é conferida aqui (nível no módulo) e de novo pela RLS, por unidade/CNPJ.
 * - Nada é excluído: lançamento é cancelado com motivo; comprovante é marcado como removido.
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const NAO_SALVO: EstadoFormulario = { tipo: "erro", mensagem: "Registro não encontrado ou sem permissão para alterá-lo." };

async function exigirNivel(minimo: Nivel) {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "financeiro", minimo) ? contexto : null;
}

// -----------------------------------------------------------------------------
// Categorias
// -----------------------------------------------------------------------------
export async function salvarCategoria(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, ["tipo", "nome", "situacao"] as const);
  const r = id ? categoriaEdicaoSchema.safeParse(campos) : categoriaSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const consulta = id
    ? supabase.from("categorias_financeiras").update(r.data).eq("id", id).eq("organizacao_id", organizacaoId).select("id")
    : supabase.from("categorias_financeiras").insert({ ...r.data, organizacao_id: organizacaoId }).select("id");
  const { data, error } = await consulta;
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe uma categoria com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarCategoria"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/financeiro", "layout");
  redirect("/painel/financeiro/categorias");
}

/** Cria as categorias sugeridas que ainda não existem (nenhuma é sobrescrita). */
export async function criarCategoriasSugeridas(): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const supabase = await createSupabaseServerClient();
  const { data: existentes, error: erroLeitura } = await supabase
    .from("categorias_financeiras")
    .select("tipo, nome")
    .eq("organizacao_id", organizacaoId);
  if (erroLeitura) return { tipo: "erro", mensagem: mensagemDoErro(erroLeitura, "criarCategoriasSugeridas") };
  const chave = (tipo: string, nome: string) => `${tipo}|${nome.trim().toLocaleLowerCase("pt-BR")}`;
  const ja = new Set((existentes ?? []).map((c) => chave(c.tipo, c.nome)));
  const novas = CATEGORIAS_SUGERIDAS.filter((c) => !ja.has(chave(c.tipo, c.nome))).map((c) => ({ ...c, organizacao_id: organizacaoId }));
  if (novas.length) {
    const { error } = await supabase.from("categorias_financeiras").insert(novas);
    if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "criarCategoriasSugeridas") };
  }
  revalidatePath("/painel/financeiro", "layout");
  return { tipo: "sucesso", mensagem: novas.length ? `${novas.length} categorias criadas.` : "Todas as categorias sugeridas já existem." };
}

// -----------------------------------------------------------------------------
// Contas
// -----------------------------------------------------------------------------
const CAMPOS_CONTA = [
  "pessoaJuridicaId", "nome", "tipo", "banco", "agencia", "numeroConta", "saldoInicial", "dataSaldoInicial", "situacao",
] as const;

export async function salvarConta(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, CAMPOS_CONTA);
  const r = id ? contaEdicaoSchema.safeParse(campos) : contaSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const d = r.data;
  const registro = {
    nome: d.nome,
    tipo: d.tipo,
    banco: d.banco,
    agencia: d.agencia,
    numero_conta: d.numeroConta,
    saldo_inicial: centavosParaDecimal(d.saldoInicial),
    data_saldo_inicial: d.dataSaldoInicial,
    situacao: d.situacao,
  };
  const supabase = await createSupabaseServerClient();
  const consulta = id
    ? supabase.from("contas_financeiras").update(registro).eq("id", id).eq("organizacao_id", organizacaoId).select("id")
    : supabase
        .from("contas_financeiras")
        .insert({ ...registro, organizacao_id: organizacaoId, pessoa_juridica_id: "pessoaJuridicaId" in d ? d.pessoaJuridicaId : null })
        .select("id");
  const { data, error } = await consulta;
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Este CNPJ já tem uma conta com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarConta"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/financeiro", "layout");
  redirect("/painel/financeiro/contas");
}

// -----------------------------------------------------------------------------
// Lançamentos
// -----------------------------------------------------------------------------
const CAMPOS_LANCAMENTO = [
  "unidadeId", "tipo", "categoriaId", "contaId", "data", "valor", "descricao", "formaPagamento", "documento", "observacao",
] as const;

export async function salvarLancamento(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, CAMPOS_LANCAMENTO);
  const r = lancamentoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const d = r.data;
  const registro = {
    unidade_id: d.unidadeId,
    tipo: d.tipo,
    categoria_id: d.categoriaId,
    conta_id: d.contaId,
    data: d.data,
    valor: centavosParaDecimal(d.valor),
    descricao: d.descricao,
    forma_pagamento: d.formaPagamento,
    documento: d.documento,
    observacao: d.observacao,
  };
  const supabase = await createSupabaseServerClient();
  const consulta = id
    ? supabase.from("lancamentos").update(registro).eq("id", id).eq("organizacao_id", organizacaoId).select("id")
    : supabase.from("lancamentos").insert({ ...registro, organizacao_id: organizacaoId }).select("id");
  const { data, error } = await consulta;
  if (error) {
    // A conta precisa ser do CNPJ da unidade (chave composta no banco).
    if (error.code === "23503" && /conta/.test(error.message)) {
      return { erros: { contaId: ["A conta não é do CNPJ responsável pela unidade."] }, valores: campos };
    }
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarLancamento"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/financeiro", "layout");
  redirect(`/painel/financeiro/lancamentos/${data[0].id}`);
}

export async function cancelarLancamento(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lancamentos")
    .update({ situacao: "cancelado", motivo_cancelamento: r.data.motivo })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "cancelarLancamento"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/financeiro", "layout");
  return { tipo: "sucesso", mensagem: "Lançamento cancelado." };
}

// -----------------------------------------------------------------------------
// Comprovantes (Storage privado "comprovantes")
// -----------------------------------------------------------------------------

/** Confere a assinatura do arquivo: o tipo informado pelo navegador não basta. */
function conteudoConfere(bytes: Uint8Array, tipo: string): boolean {
  const inicio = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  switch (tipo) {
    case "application/pdf":
      return inicio(0x25, 0x50, 0x44, 0x46); // %PDF
    case "image/jpeg":
      return inicio(0xff, 0xd8, 0xff);
    case "image/png":
      return inicio(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp":
      return inicio(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    default:
      return false;
  }
}

export async function enviarComprovante(lancamentoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const arquivo = formData.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erros: { arquivo: ["Escolha um arquivo."] } };
  const extensao = TIPOS_COMPROVANTE[arquivo.type];
  if (!extensao) return { erros: { arquivo: ["Envie PDF, JPG, PNG ou WEBP."] } };
  if (arquivo.size > TAMANHO_MAXIMO_COMPROVANTE) return { erros: { arquivo: ["O arquivo passa de 5 MB."] } };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!conteudoConfere(bytes, arquivo.type)) return { erros: { arquivo: ["O conteúdo do arquivo não corresponde ao tipo informado."] } };

  const nome = arquivo.name.replace(/[\u0000-\u001f]/g, "").trim().slice(-200) || `comprovante.${extensao}`;
  const caminho = `${organizacaoId}/${lancamentoId}/${randomUUID()}.${extensao}`;
  const supabase = await createSupabaseServerClient();

  // Primeiro o registro (o banco confere permissão, lançamento ativo e mês aberto),
  // depois o arquivo (a política do Storage confere de novo).
  const { data, error } = await supabase
    .from("lancamento_anexos")
    .insert({
      organizacao_id: organizacaoId,
      lancamento_id: lancamentoId,
      caminho,
      nome_arquivo: nome,
      tipo_mime: arquivo.type,
      tamanho: arquivo.size,
    })
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "enviarComprovante") };
  if (!data?.length) return NAO_SALVO;

  const envio = await supabase.storage.from("comprovantes").upload(caminho, bytes, { contentType: arquivo.type, upsert: false });
  if (envio.error) {
    console.error("[enviarComprovante] storage", envio.error.message);
    await supabase.from("lancamento_anexos").update({ situacao: "removido" }).eq("id", data[0].id);
    return { tipo: "erro", mensagem: "Não foi possível guardar o arquivo. Tente novamente." };
  }
  revalidatePath(`/painel/financeiro/lancamentos/${lancamentoId}`);
  return { tipo: "sucesso", mensagem: "Comprovante anexado." };
}

export async function removerComprovante(anexoId: string, lancamentoId: string): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lancamento_anexos")
    .update({ situacao: "removido" })
    .eq("id", anexoId)
    .eq("lancamento_id", lancamentoId)
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "removerComprovante") };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(`/painel/financeiro/lancamentos/${lancamentoId}`);
  return { tipo: "sucesso", mensagem: "Comprovante removido do lançamento (o arquivo fica guardado no histórico)." };
}

// -----------------------------------------------------------------------------
// Fechamento mensal
// -----------------------------------------------------------------------------
export async function fecharMes(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["pessoaJuridicaId", "competencia"] as const);
  const r = fechamentoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("fechamentos_mensais")
    .insert({ organizacao_id: contexto.organizacao.id, pessoa_juridica_id: r.data.pessoaJuridicaId, competencia: `${r.data.competencia}-01` })
    .select("id");
  if (error) {
    if (error.code === "23505") return { tipo: "erro", mensagem: "Este mês já está fechado para o CNPJ.", valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "fecharMes"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath("/painel/financeiro", "layout");
  return { tipo: "sucesso", mensagem: "Mês fechado. Os lançamentos do período não podem mais ser alterados." };
}

export async function reabrirMes(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const { organizacao } = await exigirOrganizacao();
  if (!organizacao.adminOrganizacao) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reabrir_fechamento", { p_fechamento_id: id, p_motivo: r.data.motivo });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "reabrirMes"), valores: campos };
  revalidatePath("/painel/financeiro", "layout");
  return { tipo: "sucesso", mensagem: "Mês reaberto. O motivo ficou registrado na auditoria." };
}
