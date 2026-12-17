"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { conteudoConfere, nomeDoArquivo } from "@/lib/arquivos";
import { hoje } from "@/lib/datas";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { pode, type Nivel } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  TIPOS_ARQUIVO,
  TIPOS_SUGERIDOS,
  conferirArquivos,
  documentoSchema,
  edicaoDocumentoSchema,
  edicaoTipoSchema,
  motivoSchema,
  tipoSchema,
  versaoSchema,
} from "./schemas";

/**
 * Ações de documentos e licenças.
 * - A organização vem SEMPRE da sessão; a permissão é conferida aqui (nível no
 *   módulo) e de novo pela RLS, por unidade ou CNPJ.
 * - Nada é excluído: documento é arquivado com motivo, versão antiga fica como
 *   substituída e arquivo é marcado como removido (o arquivo fica no Storage).
 */

const SEM_PERMISSAO: EstadoFormulario = { tipo: "erro", mensagem: "Você não tem permissão para esta operação." };
const NAO_SALVO: EstadoFormulario = { tipo: "erro", mensagem: "Registro não encontrado ou sem permissão para alterá-lo." };
const BASE = "/painel/documentos";
const BUCKET = "documentos";

async function exigirNivel(minimo: Nivel) {
  const contexto = await exigirOrganizacao();
  return pode(contexto.organizacao.permissoes, "documentos", minimo) ? contexto : null;
}

// -----------------------------------------------------------------------------
// Tipos de documento (administração)
// -----------------------------------------------------------------------------
export async function salvarTipo(id: string | null, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, ["nome", "validadeQuantidade", "validadeUnidade", "situacao"] as const);
  const r = id ? edicaoTipoSchema.safeParse(campos) : tipoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const consulta = id
    ? supabase.from("tipos_documento").update(r.data).eq("id", id).eq("organizacao_id", organizacaoId).select("id")
    : supabase.from("tipos_documento").insert({ ...r.data, organizacao_id: organizacaoId }).select("id");
  const { data, error } = await consulta;
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe um tipo com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "salvarTipo"), valores: campos };
  }
  if (!data?.length) return NAO_SALVO;
  revalidatePath(BASE, "layout");
  redirect(`${BASE}/tipos`);
}

export async function criarTiposSugeridos(): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(3);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const supabase = await createSupabaseServerClient();
  const { data: existentes, error: erroLeitura } = await supabase.from("tipos_documento").select("nome").eq("organizacao_id", organizacaoId);
  if (erroLeitura) return { tipo: "erro", mensagem: mensagemDoErro(erroLeitura, "criarTiposSugeridos") };
  const chave = (nome: string) => nome.trim().toLocaleLowerCase("pt-BR");
  const ja = new Set((existentes ?? []).map((t) => chave(t.nome)));
  const novos = TIPOS_SUGERIDOS.filter((t) => !ja.has(chave(t.nome))).map((t) => ({
    organizacao_id: organizacaoId,
    nome: t.nome,
    validade_quantidade: t.quantidade,
    validade_unidade: t.unidade,
  }));
  if (novos.length === 0) return { tipo: "sucesso", mensagem: "Todos os tipos sugeridos já existem." };
  const { error } = await supabase.from("tipos_documento").insert(novos);
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "criarTiposSugeridos") };
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: `${novos.length} tipo(s) criado(s). Confira as validades: elas mudam conforme o município.` };
}

// -----------------------------------------------------------------------------
// Documentos
// -----------------------------------------------------------------------------
export async function criarDocumento(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["tipoId", "titulo", "dono", "observacoes"] as const);
  const r = documentoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documentos")
    .insert({
      organizacao_id: contexto.organizacao.id,
      tipo_id: r.data.tipoId,
      titulo: r.data.titulo,
      observacoes: r.data.observacoes,
      ...r.data.dono,
    })
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "criarDocumento"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(BASE, "layout");
  redirect(`${BASE}/${data[0].id}`);
}

export async function editarDocumento(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["tipoId", "titulo", "observacoes"] as const);
  const r = edicaoDocumentoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documentos")
    .update({ tipo_id: r.data.tipoId, titulo: r.data.titulo, observacoes: r.data.observacoes })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "editarDocumento"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: "Dados do documento salvos." };
}

export async function arquivarDocumento(id: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const campos = lerCampos(formData, ["motivo"] as const);
  const r = motivoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documentos")
    .update({ situacao: "arquivado", motivo_arquivamento: r.data.motivo })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .eq("situacao", "ativo")
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "arquivarDocumento"), valores: campos };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: "Documento arquivado. Ele deixa de contar nos vencimentos." };
}

export async function reativarDocumento(id: string): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documentos")
    .update({ situacao: "ativo" })
    .eq("id", id)
    .eq("organizacao_id", contexto.organizacao.id)
    .eq("situacao", "arquivado")
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "reativarDocumento") };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(BASE, "layout");
  return { tipo: "sucesso", mensagem: "Documento reativado." };
}

// -----------------------------------------------------------------------------
// Arquivos (Storage privado "documentos")
// -----------------------------------------------------------------------------
function arquivosDoFormulario(formData: FormData): File[] {
  return formData.getAll("arquivos").filter((a): a is File => a instanceof File && a.size > 0);
}

/**
 * Guarda os arquivos de uma versão: primeiro o registro (o banco confere a
 * permissão e se a versão é a vigente), depois o arquivo (a política do Storage
 * confere de novo). Devolve os nomes que não puderam ser guardados.
 */
async function guardarArquivos(organizacaoId: string, documentoId: string, versaoId: string, arquivos: File[]): Promise<{ falhas: string[]; erro?: string }> {
  const supabase = await createSupabaseServerClient();
  const falhas: string[] = [];
  for (const arquivo of arquivos) {
    const extensao = TIPOS_ARQUIVO[arquivo.type];
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (!conteudoConfere(bytes, arquivo.type)) {
      falhas.push(arquivo.name);
      continue;
    }
    const caminho = `${organizacaoId}/${documentoId}/${versaoId}/${randomUUID()}.${extensao}`;
    const { data, error } = await supabase
      .from("documento_arquivos")
      .insert({
        organizacao_id: organizacaoId,
        documento_id: documentoId,
        versao_id: versaoId,
        caminho,
        nome_arquivo: nomeDoArquivo(arquivo.name, `documento.${extensao}`),
        tipo_mime: arquivo.type,
        tamanho: arquivo.size,
      })
      .select("id");
    if (error) return { falhas, erro: mensagemDoErro(error, "guardarArquivos") };
    if (!data?.length) return { falhas, erro: NAO_SALVO.mensagem };
    const envio = await supabase.storage.from(BUCKET).upload(caminho, bytes, { contentType: arquivo.type, upsert: false });
    if (envio.error) {
      console.error("[guardarArquivos] storage", envio.error.message);
      await supabase.from("documento_arquivos").update({ situacao: "removido" }).eq("id", data[0].id);
      falhas.push(arquivo.name);
    }
  }
  return { falhas };
}

/** Confere tipo, tamanho e assinatura antes de gravar qualquer coisa. */
async function validarArquivos(arquivos: File[], obrigatorio: boolean): Promise<string | null> {
  const problema = conferirArquivos(arquivos, obrigatorio);
  if (problema) return problema;
  for (const a of arquivos) {
    const inicio = new Uint8Array(await a.slice(0, 16).arrayBuffer());
    if (!conteudoConfere(inicio, a.type)) return `"${a.name}": o conteúdo não corresponde ao tipo do arquivo.`;
  }
  return null;
}

/** Registra uma versão (a primeira ou uma renovação), com os arquivos dela. */
export async function registrarVersao(documentoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, ["emitidoEm", "validadeQuantidade", "validadeUnidade", "numeroDocumento", "observacoes"] as const);
  const r = versaoSchema(hoje()).safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const arquivos = arquivosDoFormulario(formData);
  const problema = await validarArquivos(arquivos, true);
  if (problema) return { erros: { arquivos: [problema] }, valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documento_versoes")
    .insert({ ...r.data, organizacao_id: organizacaoId, documento_id: documentoId })
    .select("id, numero");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "registrarVersao"), valores: campos };
  if (!data?.length) return NAO_SALVO;

  const { falhas, erro } = await guardarArquivos(organizacaoId, documentoId, data[0].id, arquivos);
  revalidatePath(BASE, "layout");
  if (erro || falhas.length) {
    return {
      tipo: "erro",
      mensagem: `A versão ${data[0].numero} foi registrada, mas ${falhas.length ? `não foi possível guardar: ${falhas.join(", ")}` : erro}. Envie os arquivos de novo na versão vigente.`,
    };
  }
  return { tipo: "sucesso", mensagem: `Versão ${data[0].numero} registrada com ${arquivos.length} arquivo(s).` };
}

/** Acrescenta arquivos à versão vigente. */
export async function enviarArquivos(documentoId: string, versaoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const arquivos = arquivosDoFormulario(formData);
  const problema = await validarArquivos(arquivos, true);
  if (problema) return { erros: { arquivos: [problema] } };
  const { falhas, erro } = await guardarArquivos(contexto.organizacao.id, documentoId, versaoId, arquivos);
  revalidatePath(`${BASE}/${documentoId}`);
  if (erro) return { tipo: "erro", mensagem: erro };
  if (falhas.length) return { tipo: "erro", mensagem: `Não foi possível guardar: ${falhas.join(", ")}. Tente novamente.` };
  return { tipo: "sucesso", mensagem: `${arquivos.length} arquivo(s) anexado(s).` };
}

export async function removerArquivo(arquivoId: string, documentoId: string): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documento_arquivos")
    .update({ situacao: "removido" })
    .eq("id", arquivoId)
    .eq("documento_id", documentoId)
    .eq("situacao", "ativo")
    .select("id");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "removerArquivo") };
  if (!data?.length) return NAO_SALVO;
  revalidatePath(`${BASE}/${documentoId}`);
  return { tipo: "sucesso", mensagem: "Arquivo removido do documento (fica guardado no histórico)." };
}
