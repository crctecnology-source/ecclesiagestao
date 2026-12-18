import "server-only";

import { conteudoConfere } from "@/lib/arquivos";
import type { EnvioDireto } from "@/lib/formularios";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Envio direto de arquivos ao Storage (sem passar pelo servidor do site, que na
 * Vercel aceita no máximo 4,5 MB por requisição).
 *
 * 1. A ação lê só a descrição dos arquivos (nome, tipo, tamanho), registra cada
 *    um como "pendente" e pede um link de envio assinado (com a sessão do
 *    usuário; a política do Storage exige o registro pendente).
 * 2. O navegador envia cada arquivo pelo seu link.
 * 3. A confirmação baixa o arquivo, confere a assinatura do conteúdo e ativa o
 *    registro; o banco ainda confere se o objeto tem o mesmo tamanho e tipo.
 */

export type DescricaoArquivo = { nome: string; tipo: string; tamanho: number };

/** Lê a descrição dos arquivos que o navegador vai enviar (campo `<nome>Descricao`). */
export function lerDescricoes(formData: FormData, campo: string): DescricaoArquivo[] {
  try {
    const lista = JSON.parse(String(formData.get(`${campo}Descricao`) ?? "[]"));
    if (!Array.isArray(lista) || lista.length > 20) return [];
    return lista
      .filter((d) => d && typeof d.nome === "string" && typeof d.tipo === "string" && Number.isInteger(d.tamanho))
      .map((d) => ({ nome: String(d.nome).slice(0, 300), tipo: String(d.tipo).slice(0, 100), tamanho: Number(d.tamanho) }));
  } catch {
    return [];
  }
}

/** Pede ao Storage um link de envio para cada caminho já registrado como pendente. */
export async function linksDeEnvio(bucket: string, registros: { id: string; caminho: string; indice: number }[]): Promise<EnvioDireto | null> {
  const supabase = await createSupabaseServerClient();
  const envios: EnvioDireto["envios"] = [];
  for (const r of registros) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(r.caminho);
    if (error || !data?.token) {
      console.error("[linksDeEnvio]", error?.message);
      return null;
    }
    envios.push({ id: r.id, caminho: r.caminho, token: data.token, indice: r.indice });
  }
  return { bucket, envios };
}

/** Baixa o objeto enviado e confere tamanho e assinatura do conteúdo. */
export async function conteudoEnviadoConfere(bucket: string, caminho: string, tipo: string, tamanho: number): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(bucket).download(caminho);
  if (error || !data) return false;
  if (data.size !== tamanho) return false;
  const inicio = new Uint8Array(await data.slice(0, 16).arrayBuffer());
  return conteudoConfere(inicio, tipo);
}
