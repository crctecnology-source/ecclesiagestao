import Link from "next/link";
import { Selo } from "@/components/ui/pagina";
import type { Celebracao, SituacaoInscricao } from "@/features/batismo/consultas";
import { formatarData } from "@/lib/datas";

export const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export const SELO_INSCRICAO: Record<SituacaoInscricao, React.ReactNode> = {
  pendente: <Selo cor="alerta">Pendente</Selo>,
  aprovada: <Selo cor="azul">Aprovada</Selo>,
  batizada: <Selo cor="verde">Batizado(a)</Selo>,
  recusada: <Selo>Recusada</Selo>,
  desistiu: <Selo>Desistiu</Selo>,
};

export const SELO_CELEBRACAO: Record<Celebracao["situacao"], React.ReactNode> = {
  agendada: <Selo cor="azul">Agendada</Selo>,
  realizada: <Selo cor="verde">Realizada</Selo>,
  cancelada: <Selo>Cancelada</Selo>,
};

/** "15/03/2027 às 19:00". */
export function quando(c: Pick<Celebracao, "data" | "horario">): string {
  return c.horario ? `${formatarData(c.data)} às ${c.horario.slice(0, 5)}` : formatarData(c.data);
}

export function Dados({ linhas }: { linhas: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo} className="contents">
          <dt className="text-ink-muted">{rotulo}</dt>
          <dd className="font-medium break-words text-ink">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Abas do batismo. */
export function SubmenuBatismo({ atual, pendentes }: { atual: "inscricoes" | "celebracoes" | "links"; pendentes?: number }) {
  const abas = [
    { chave: "inscricoes", href: "/painel/batismo", rotulo: pendentes ? `Inscrições (${pendentes})` : "Inscrições" },
    { chave: "celebracoes", href: "/painel/batismo/celebracoes", rotulo: "Celebrações" },
    { chave: "links", href: "/painel/batismo/links", rotulo: "Links públicos" },
  ];
  return (
    <nav aria-label="Seções do batismo" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {abas.map((a) => (
        <Link
          key={a.chave}
          href={a.href}
          aria-current={a.chave === atual ? "page" : undefined}
          className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
            a.chave === atual ? "border-brand-800 text-brand-800" : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
