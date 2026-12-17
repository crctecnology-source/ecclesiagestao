import "server-only";

import { notFound } from "next/navigation";
import { deslocarDias } from "@/lib/datas";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FiltroDocumentos } from "./schemas";

/**
 * Leituras de documentos e licenças, sempre com a sessão do usuário: a RLS
 * devolve só o que ele alcança (unidade ou CNPJ com nível no módulo).
 */

function falha(contexto: string, erro: { message: string }): never {
  throw new Error(`Falha ao ler ${contexto}: ${erro.message}`);
}

export type TipoDocumento = {
  id: string;
  nome: string;
  validade_quantidade: number | null;
  validade_unidade: string | null;
  situacao: "ativo" | "inativo";
};

export type Documento = {
  id: string;
  tipo_id: string;
  titulo: string;
  unidade_id: string | null;
  pessoa_juridica_id: string | null;
  observacoes: string | null;
  situacao: "ativo" | "arquivado";
  motivo_arquivamento: string | null;
  versao_atual: number;
  emitido_em: string | null;
  vence_em: string | null;
  criado_em: string;
  criado_por: string | null;
  atualizado_em: string;
  atualizado_por: string | null;
};

export type Versao = {
  id: string;
  numero: number;
  emitido_em: string;
  validade_quantidade: number | null;
  validade_unidade: string | null;
  vence_em: string | null;
  numero_documento: string | null;
  observacoes: string | null;
  situacao: "vigente" | "substituida";
  criado_em: string;
  criado_por: string | null;
};

export type Arquivo = { id: string; versao_id: string; nome_arquivo: string; tipo_mime: string; tamanho: number; criado_em: string };

const COLUNAS_TIPO = "id, nome, validade_quantidade, validade_unidade, situacao";
const COLUNAS_DOCUMENTO =
  "id, tipo_id, titulo, unidade_id, pessoa_juridica_id, observacoes, situacao, motivo_arquivamento, versao_atual, emitido_em, vence_em, criado_em, criado_por, atualizado_em, atualizado_por";

export async function listarTipos(organizacaoId: string): Promise<TipoDocumento[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("tipos_documento").select(COLUNAS_TIPO).eq("organizacao_id", organizacaoId).order("nome");
  if (error) falha("os tipos de documento", error);
  return (data ?? []) as TipoDocumento[];
}

export async function lerTipo(organizacaoId: string, id: string): Promise<TipoDocumento> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("tipos_documento").select(COLUNAS_TIPO).eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("o tipo de documento", error);
  if (!data) notFound();
  return data as TipoDocumento;
}

export const LIMITE_LISTA_DOCUMENTOS = 500;

/** Documentos por filtro; `hoje` vem da tela (fuso de Brasília). */
export async function listarDocumentos(organizacaoId: string, filtro: FiltroDocumentos, hoje: string): Promise<Documento[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase.from("documentos").select(COLUNAS_DOCUMENTO).eq("organizacao_id", organizacaoId);
  if (filtro === "arquivados") consulta = consulta.eq("situacao", "arquivado");
  else consulta = consulta.eq("situacao", "ativo");
  if (filtro === "vencidos") consulta = consulta.lt("vence_em", hoje);
  if (filtro === "vencendo") consulta = consulta.gte("vence_em", hoje).lte("vence_em", deslocarDias(hoje, 60));
  const { data, error } = await consulta
    .order("vence_em", { ascending: true, nullsFirst: false })
    .order("titulo")
    .limit(LIMITE_LISTA_DOCUMENTOS);
  if (error) falha("os documentos", error);
  return (data ?? []) as Documento[];
}

/** Quantos documentos ativos estão vencidos e quantos vencem nos próximos 60 dias. */
export async function contarVencimentos(organizacaoId: string, hoje: string): Promise<{ vencidos: number; vencendo: number }> {
  const supabase = await createSupabaseServerClient();
  const base = () => supabase.from("documentos").select("id", { count: "exact", head: true }).eq("organizacao_id", organizacaoId).eq("situacao", "ativo");
  const [vencidos, vencendo] = await Promise.all([
    base().lt("vence_em", hoje),
    base().gte("vence_em", hoje).lte("vence_em", deslocarDias(hoje, 60)),
  ]);
  if (vencidos.error) falha("os vencimentos", vencidos.error);
  if (vencendo.error) falha("os vencimentos", vencendo.error);
  return { vencidos: vencidos.count ?? 0, vencendo: vencendo.count ?? 0 };
}

export async function lerDocumento(organizacaoId: string, id: string): Promise<Documento> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("documentos").select(COLUNAS_DOCUMENTO).eq("organizacao_id", organizacaoId).eq("id", id).maybeSingle();
  if (error) falha("o documento", error);
  if (!data) notFound();
  return data as Documento;
}

export async function listarVersoes(documentoId: string): Promise<Versao[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documento_versoes")
    .select("id, numero, emitido_em, validade_quantidade, validade_unidade, vence_em, numero_documento, observacoes, situacao, criado_em, criado_por")
    .eq("documento_id", documentoId)
    .order("numero", { ascending: false });
  if (error) falha("as versões", error);
  return (data ?? []) as Versao[];
}

export async function listarArquivos(documentoId: string): Promise<Arquivo[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documento_arquivos")
    .select("id, versao_id, nome_arquivo, tipo_mime, tamanho, criado_em")
    .eq("documento_id", documentoId)
    .eq("situacao", "ativo")
    .order("criado_em");
  if (error) falha("os arquivos", error);
  return data ?? [];
}

async function idsComNivel(funcao: "minhas_unidades_com_nivel" | "meus_cnpjs_com_nivel", coluna: string, organizacaoId: string, nivelMinimo: number) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(funcao, { p_organizacao_id: organizacaoId, p_modulo: "documentos", p_nivel_minimo: nivelMinimo });
  if (error) falha("as permissões", error);
  return new Set(((data ?? []) as Record<string, string>[]).map((l) => l[coluna]));
}

/** Unidades e CNPJs em que o usuário tem pelo menos o nível pedido em documentos. */
export async function alcanceDocumentos(organizacaoId: string, nivelMinimo: number): Promise<{ unidades: Set<string>; cnpjs: Set<string> }> {
  const [unidades, cnpjs] = await Promise.all([
    idsComNivel("minhas_unidades_com_nivel", "unidade_id", organizacaoId, nivelMinimo),
    idsComNivel("meus_cnpjs_com_nivel", "pessoa_juridica_id", organizacaoId, nivelMinimo),
  ]);
  return { unidades, cnpjs };
}

/** O usuário edita este documento? (a RLS confere de novo em cada gravação) */
export function editaDocumento(d: Pick<Documento, "unidade_id" | "pessoa_juridica_id">, alcance: { unidades: Set<string>; cnpjs: Set<string> }): boolean {
  return d.unidade_id ? alcance.unidades.has(d.unidade_id) : !!d.pessoa_juridica_id && alcance.cnpjs.has(d.pessoa_juridica_id);
}
