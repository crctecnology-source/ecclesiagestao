import type { Metadata } from "next";
import Link from "next/link";
import { classesDeBotao } from "@/components/ui/botao";
import { CabecalhoPagina, Selo } from "@/components/ui/pagina";
import { abrirNotificacao, marcarTodasComoLidas } from "@/features/notificacoes/actions";
import { LIMITE_LISTA_NOTIFICACOES, atualizarNotificacoes, listarNotificacoes, type TipoNotificacao } from "@/features/notificacoes/consultas";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Notificações" };

const ROTULO: Record<TipoNotificacao, React.ReactNode> = {
  transferencia_pedida: <Selo cor="alerta">Transferência</Selo>,
  transferencia_decidida: <Selo cor="azul">Transferência</Selo>,
  solicitacao_cadastro: <Selo cor="alerta">Secretaria</Selo>,
  inscricao_batismo: <Selo cor="alerta">Batismo</Selo>,
  documento_vencendo: <Selo cor="alerta">Documento</Selo>,
  documento_vencido: <Selo cor="perigo">Documento</Selo>,
};

const MOMENTO = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function NotificacoesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const [{ organizacao }, parametros] = await Promise.all([exigirPermissao("notificacoes", 1), searchParams]);
  const filtro = parametros.ver === "todas" ? "todas" : "abertas";
  // Cria os avisos de vencimento antes de listar.
  await atualizarNotificacoes(organizacao.id);
  const notificacoes = await listarNotificacoes(organizacao.id, filtro);

  return (
    <>
      <CabecalhoPagina
        titulo="Notificações"
        descricao="Avisos do que precisa da sua ação nas unidades em que você trabalha: pedidos de transferência, solicitações de cadastro, inscrições de batismo e documentos vencendo."
      />
      <div className="my-4 flex flex-wrap items-center gap-2">
        {(
          [
            ["abertas", "Não lidas"],
            ["todas", "Todas"],
          ] as const
        ).map(([valor, rotulo]) => (
          <Link
            key={valor}
            href={valor === "todas" ? "/painel/notificacoes?ver=todas" : "/painel/notificacoes"}
            aria-current={valor === filtro ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              valor === filtro ? "border-brand-800 bg-brand-800 text-white" : "border-line-strong text-ink hover:bg-canvas"
            }`}
          >
            {rotulo}
          </Link>
        ))}
        {filtro === "abertas" && notificacoes.length > 0 && (
          <form action={marcarTodasComoLidas} className="ml-auto">
            <button type="submit" className={classesDeBotao("secundario")}>
              Marcar todas como lidas
            </button>
          </form>
        )}
      </div>

      {notificacoes.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-ink-muted">
          {filtro === "abertas" ? "Nenhum aviso novo. Tudo em dia." : "Nenhum aviso ainda."}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {notificacoes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-3 p-4">
              {ROTULO[n.tipo]}
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${n.lida || n.resolvida_em ? "text-ink-muted" : "font-semibold text-ink"}`}>{n.titulo}</p>
                <p className="text-xs text-ink-muted">
                  {MOMENTO.format(new Date(n.criado_em))}
                  {n.resolvida_em ? " · resolvido" : n.lida ? " · lido" : ""}
                </p>
              </div>
              <form action={abrirNotificacao.bind(null, n.id)}>
                <button type="submit" className={classesDeBotao("secundario")}>
                  Abrir
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {notificacoes.length === LIMITE_LISTA_NOTIFICACOES && (
        <p className="mt-2 text-xs text-ink-muted">Mostrando os {LIMITE_LISTA_NOTIFICACOES} mais recentes.</p>
      )}
    </>
  );
}
