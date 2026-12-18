"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Só caminhos internos do painel (o banco já restringe o formato do link). */
const LINK_VALIDO = /^\/painel\/[a-z0-9/-]+$/;

async function exigirNotificacoes() {
  const contexto = await exigirOrganizacao();
  if (!pode(contexto.organizacao.permissoes, "notificacoes", 1)) redirect("/painel");
  return contexto;
}

/** Marca o aviso como lido e abre o que ele indica. */
export async function abrirNotificacao(id: string) {
  const { organizacao } = await exigirNotificacoes();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("notificacoes").select("link").eq("id", id).maybeSingle();
  if (!data) redirect("/painel/notificacoes");
  const { error } = await supabase.rpc("marcar_notificacoes_lidas", { p_organizacao_id: organizacao.id, p_ids: [id] });
  if (error) console.error("marcar_notificacoes_lidas:", error.message);
  revalidatePath("/painel", "layout");
  redirect(LINK_VALIDO.test(data.link) ? data.link : "/painel/notificacoes");
}

export async function marcarTodasComoLidas() {
  const { organizacao } = await exigirNotificacoes();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("marcar_notificacoes_lidas", { p_organizacao_id: organizacao.id });
  if (error) throw new Error(`Falha ao marcar as notificações: ${error.message}`);
  revalidatePath("/painel", "layout");
}
