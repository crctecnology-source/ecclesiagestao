import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoPagina, LinkTexto, Tabela } from "@/components/ui/pagina";
import { contarInscricoesPendentes, listarCelebracoes, listarInscricoes, type SituacaoInscricao } from "@/features/batismo/consultas";
import { SITUACOES_INSCRICAO } from "@/features/batismo/schemas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { formatarData } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SELO_INSCRICAO, SubmenuBatismo, formatoMomento } from "./comum";

export const metadata: Metadata = { title: "Batismo" };

export default async function BatismoPage({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const [{ organizacao }, filtros] = await Promise.all([exigirPermissao("batismo", 1), searchParams]);
  const situacao = (SITUACOES_INSCRICAO.some((s) => s.valor === filtros.situacao) ? filtros.situacao : "pendente") as SituacaoInscricao;

  if (!pode(organizacao.permissoes, "batismo", 2)) {
    return (
      <>
        <CabecalhoPagina titulo="Batismo" descricao="Inscrições, preparação e celebrações de batismo." />
        <SubmenuBatismo atual="inscricoes" />
        <p className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-ink-muted">
          As inscrições têm dados pessoais e ficam visíveis só para quem conduz o batismo. Você pode ver as celebrações e os links públicos.
        </p>
      </>
    );
  }

  const [inscricoes, pendentes, unidades, celebracoes] = await Promise.all([
    listarInscricoes(organizacao.id, situacao),
    contarInscricoesPendentes(organizacao.id),
    listarUnidades(organizacao.id),
    situacao === "aprovada" ? listarCelebracoes(organizacao.id, "agendada") : Promise.resolve([]),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const dataCelebracao = new Map(celebracoes.map((c) => [c.id, c.data]));

  return (
    <>
      <CabecalhoPagina titulo="Batismo" descricao="Inscrições recebidas pelos links públicos. Nenhuma inscrição é aprovada sem alguém da igreja." />
      <SubmenuBatismo atual="inscricoes" pendentes={pendentes} />
      <nav aria-label="Filtrar por situação" className="mb-4 flex flex-wrap gap-2">
        {SITUACOES_INSCRICAO.map((s) => (
          <Link
            key={s.valor}
            href={`/painel/batismo?situacao=${s.valor}`}
            aria-current={s.valor === situacao ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              s.valor === situacao ? "border-brand-800 bg-brand-800 text-white" : "border-line-strong text-ink hover:bg-canvas"
            }`}
          >
            {s.rotulo}
          </Link>
        ))}
      </nav>
      <Tabela
        linhas={inscricoes}
        chave={(i) => i.id}
        vazio={situacao === "pendente" ? "Nenhuma inscrição aguardando análise." : "Nenhuma inscrição nesta situação."}
        colunas={[
          { titulo: "Nome", valor: (i) => <LinkTexto href={`/painel/batismo/inscricoes/${i.id}`}>{i.nome}</LinkTexto> },
          { titulo: "Unidade", valor: (i) => nomeUnidade.get(i.unidade_id) ?? "—" },
          situacao === "aprovada"
            ? {
                titulo: "Andamento",
                valor: (i) =>
                  [
                    i.preparacao_concluida_em ? "Preparação concluída" : "Em preparação",
                    i.celebracao_id && dataCelebracao.has(i.celebracao_id) ? `Celebração em ${formatarData(dataCelebracao.get(i.celebracao_id)!)}` : "Sem celebração",
                  ].join(" · "),
              }
            : situacao === "batizada"
              ? { titulo: "Batismo", valor: (i) => (i.batizado_em ? formatarData(i.batizado_em) : "—") }
              : { titulo: "Enviada em", valor: (i) => formatoMomento.format(new Date(i.criado_em)) },
          { titulo: "Situação", valor: (i) => SELO_INSCRICAO[i.situacao] },
        ]}
      />
    </>
  );
}
