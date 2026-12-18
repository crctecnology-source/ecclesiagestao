import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Avisos do painel. A RLS devolve só os avisos de unidades e CNPJs em que o
 * usuário edita o módulo de origem e tem acesso às notificações; a leitura
 * (lido/não lido) é do próprio usuário.
 */

export type TipoNotificacao =
  | "transferencia_pedida"
  | "transferencia_decidida"
  | "solicitacao_cadastro"
  | "inscricao_batismo"
  | "documento_vencendo"
  | "documento_vencido";

export type Notificacao = {
  id: string;
  tipo: TipoNotificacao;
  titulo: string;
  link: string;
  resolvida_em: string | null;
  criado_em: string;
  lida: boolean;
};

export const LIMITE_LISTA_NOTIFICACOES = 100;

/** Gera os avisos de vencimento e devolve quantos avisos em aberto o usuário tem. */
export async function atualizarNotificacoes(organizacaoId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("atualizar_notificacoes", { p_organizacao_id: organizacaoId });
  if (error) {
    // O contador não pode derrubar o painel: sem ele, o menu só não mostra o número.
    console.error("atualizar_notificacoes:", error.message);
    return 0;
  }
  return (data as number) ?? 0;
}

/** Em aberto: não lidos e não resolvidos. Todos: os mais recentes, de qualquer situação. */
export async function listarNotificacoes(organizacaoId: string, filtro: "abertas" | "todas"): Promise<Notificacao[]> {
  const supabase = await createSupabaseServerClient();
  let consulta = supabase
    .from("notificacoes")
    .select("id, tipo, titulo, link, resolvida_em, criado_em, notificacoes_leituras(lida_em)")
    .eq("organizacao_id", organizacaoId)
    .order("criado_em", { ascending: false })
    .limit(LIMITE_LISTA_NOTIFICACOES);
  if (filtro === "abertas") consulta = consulta.is("resolvida_em", null);
  const { data, error } = await consulta;
  if (error) throw new Error(`Falha ao ler as notificações: ${error.message}`);
  const linhas = (data ?? []).map(({ notificacoes_leituras, ...n }) => ({
    ...(n as Omit<Notificacao, "lida">),
    lida: (notificacoes_leituras as unknown[] | null)?.length ? true : false,
  }));
  return filtro === "abertas" ? linhas.filter((n) => !n.lida) : linhas;
}
