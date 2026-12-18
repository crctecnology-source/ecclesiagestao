"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeDoArquivo } from "@/lib/arquivos";
import { conteudoEnviadoConfere, lerDescricoes, linksDeEnvio } from "@/lib/envio-direto";
import { hoje } from "@/lib/datas";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EnvioDireto, type EstadoFormulario } from "@/lib/formularios";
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
/** Descrição dos arquivos escolhidos (os arquivos vão direto ao Storage). */
function arquivosDoFormulario(formData: FormData) {
  return lerDescricoes(formData, "arquivos").map((d) => ({ name: d.nome, type: d.tipo, size: d.tamanho }));
}

/**
 * Registra os arquivos de uma versão como pendentes (o banco confere a
 * permissão e se a versão é a vigente) e devolve os links de envio direto.
 */
async function prepararArquivos(
  organizacaoId: string,
  documentoId: string,
  versaoId: string,
  arquivos: { name: string; type: string; size: number }[],
): Promise<{ envioDireto?: EnvioDireto; erro?: string }> {
  const supabase = await createSupabaseServerClient();
  const registros: { id: string; caminho: string; indice: number }[] = [];
  for (const [indice, arquivo] of arquivos.entries()) {
    const extensao = TIPOS_ARQUIVO[arquivo.type];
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
    if (error) return { erro: mensagemDoErro(error, "prepararArquivos") };
    if (!data?.length) return { erro: NAO_SALVO.mensagem };
    registros.push({ id: data[0].id, caminho, indice });
  }
  const envioDireto = await linksDeEnvio(BUCKET, registros);
  return envioDireto ? { envioDireto } : { erro: "Não foi possível preparar o envio dos arquivos. Tente novamente." };
}

/**
 * Depois do envio pelo navegador: confere cada arquivo (tamanho e conteúdo) e
 * ativa; os que não chegaram ou não conferem ficam como removidos.
 */
export async function confirmarArquivos(documentoId: string, enviados: string[], falharam: string[]): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const supabase = await createSupabaseServerClient();
  const ids = [...enviados, ...falharam].filter((id) => /^[0-9a-f-]{36}$/.test(id)).slice(0, 20);
  const { data: pendentes } = await supabase
    .from("documento_arquivos")
    .select("id, caminho, nome_arquivo, tipo_mime, tamanho")
    .eq("documento_id", documentoId)
    .eq("situacao", "pendente")
    .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const problemas: string[] = [];
  let ativos = 0;
  for (const a of pendentes ?? []) {
    const ok = enviados.includes(a.id) && (await conteudoEnviadoConfere(BUCKET, a.caminho, a.tipo_mime, a.tamanho));
    const { error } = await supabase.from("documento_arquivos").update({ situacao: ok ? "ativo" : "removido" }).eq("id", a.id);
    if (ok && !error) ativos++;
    else problemas.push(a.nome_arquivo);
    if (error) console.error("[confirmarArquivos]", error.message);
  }
  revalidatePath(BASE, "layout");
  if (problemas.length) {
    return {
      tipo: "erro",
      mensagem: `${ativos} arquivo(s) guardado(s). Não foi possível guardar: ${problemas.join(", ")} (o arquivo não chegou ou o conteúdo não corresponde ao tipo). Envie de novo na versão vigente.`,
    };
  }
  return { tipo: "sucesso", mensagem: `${ativos} arquivo(s) guardado(s).` };
}

/** Registra uma versão (a primeira ou uma renovação) e prepara o envio dos arquivos dela. */
export async function registrarVersao(documentoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const organizacaoId = contexto.organizacao.id;
  const campos = lerCampos(formData, ["emitidoEm", "validadeQuantidade", "validadeUnidade", "numeroDocumento", "observacoes"] as const);
  const r = versaoSchema(hoje()).safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };
  const arquivos = arquivosDoFormulario(formData);
  const problema = conferirArquivos(arquivos, true);
  if (problema) return { erros: { arquivos: [problema] }, valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documento_versoes")
    .insert({ ...r.data, organizacao_id: organizacaoId, documento_id: documentoId })
    .select("id, numero");
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "registrarVersao"), valores: campos };
  if (!data?.length) return NAO_SALVO;

  const { envioDireto, erro } = await prepararArquivos(organizacaoId, documentoId, data[0].id, arquivos);
  revalidatePath(BASE, "layout");
  if (erro) {
    return { tipo: "erro", mensagem: `A versão ${data[0].numero} foi registrada, mas ${erro} Envie os arquivos na versão vigente.` };
  }
  return { tipo: "sucesso", mensagem: `Versão ${data[0].numero} registrada.`, envioDireto };
}

/** Acrescenta arquivos à versão vigente. */
export async function enviarArquivos(documentoId: string, versaoId: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const contexto = await exigirNivel(2);
  if (!contexto) return SEM_PERMISSAO;
  const arquivos = arquivosDoFormulario(formData);
  const problema = conferirArquivos(arquivos, true);
  if (problema) return { erros: { arquivos: [problema] } };
  const { envioDireto, erro } = await prepararArquivos(contexto.organizacao.id, documentoId, versaoId, arquivos);
  if (erro) return { tipo: "erro", mensagem: erro };
  return { envioDireto };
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
