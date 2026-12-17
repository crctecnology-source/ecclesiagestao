import type { Metadata } from "next";
import Link from "next/link";
import { Aviso } from "@/components/ui/formulario";
import { CabecalhoPagina, LinkTexto, Tabela } from "@/components/ui/pagina";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { LIMITE_LISTA_TRANSFERENCIAS, listarTransferencias, unidadesDaOrganizacao } from "@/features/transferencias/consultas";
import { FILTROS_TRANSFERENCIAS, type SituacaoTransferencia } from "@/features/transferencias/schemas";
import { formatarData } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { SELO_TRANSFERENCIA, destinoDa, formatoMomento, nomeDaUnidade } from "./comum";

export const metadata: Metadata = { title: "Transferências" };

export default async function TransferenciasPage({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const [{ organizacao }, parametros] = await Promise.all([exigirPermissao("transferencias", 1), searchParams]);
  const situacao = (FILTROS_TRANSFERENCIAS.some((f) => f.valor === parametros.situacao) ? parametros.situacao : "pendente") as SituacaoTransferencia;
  const [transferencias, unidades, editaveis] = await Promise.all([
    listarTransferencias(organizacao.id, situacao),
    unidadesDaOrganizacao(organizacao.id),
    unidadesComNivel(organizacao.id, "transferencias", 2),
  ]);
  const mapa = new Map(unidades.map((u) => [u.id, u]));
  const aguardando = situacao === "pendente" ? transferencias.filter((t) => t.unidade_destino_id && editaveis.has(t.unidade_destino_id)).length : 0;

  return (
    <>
      <CabecalhoPagina
        titulo="Transferências"
        descricao="Pedidos de transferência de membros entre unidades e saídas para outras igrejas. Para transferir alguém, abra a ficha do membro."
      />
      {aguardando > 0 && <Aviso tipo="alerta">{aguardando} pedido(s) aguardando a sua decisão como unidade de destino.</Aviso>}
      <nav aria-label="Filtrar por situação" className="my-4 flex flex-wrap gap-2">
        {FILTROS_TRANSFERENCIAS.map((f) => (
          <Link
            key={f.valor}
            href={`/painel/transferencias?situacao=${f.valor}`}
            aria-current={f.valor === situacao ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              f.valor === situacao ? "border-brand-800 bg-brand-800 text-white" : "border-line-strong text-ink hover:bg-canvas"
            }`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>
      <Tabela
        linhas={transferencias}
        chave={(t) => t.id}
        vazio="Nenhuma transferência nesta situação."
        colunas={[
          { titulo: "Membro", valor: (t) => <LinkTexto href={`/painel/transferencias/${t.id}`}>{t.nome_membro}</LinkTexto> },
          { titulo: "De", valor: (t) => nomeDaUnidade(mapa, t.unidade_origem_id) },
          { titulo: "Para", valor: (t) => destinoDa(t, mapa) },
          {
            titulo: situacao === "concluida" ? "Data" : "Pedido em",
            valor: (t) => (t.data_transferencia && situacao === "concluida" ? formatarData(t.data_transferencia) : formatoMomento.format(new Date(t.criado_em))),
          },
          { titulo: "Situação", valor: (t) => SELO_TRANSFERENCIA[t.situacao] },
        ]}
      />
      {transferencias.length === LIMITE_LISTA_TRANSFERENCIAS && (
        <p className="mt-2 text-xs text-ink-muted">Mostrando as {LIMITE_LISTA_TRANSFERENCIAS} mais recentes.</p>
      )}
    </>
  );
}
