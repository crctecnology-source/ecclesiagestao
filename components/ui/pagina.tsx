import Link from "next/link";

/** Peças de layout das telas do painel (componentes de servidor). */

export function CabecalhoPagina({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao?: string;
  acao?: { href: string; rotulo: string };
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-ink-muted">{descricao}</p>}
      </div>
      {acao && (
        <Link
          href={acao.href}
          className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900"
        >
          {acao.rotulo}
        </Link>
      )}
    </div>
  );
}

export function Cartao({ titulo, children, className = "" }: { titulo?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-5 shadow-cartao ${className}`}>
      {titulo && <h2 className="mb-4 text-base font-semibold text-ink">{titulo}</h2>}
      {children}
    </section>
  );
}

export function Selo({ cor = "neutro", children }: { cor?: "verde" | "neutro" | "alerta" | "perigo" | "azul"; children: React.ReactNode }) {
  const cores = {
    verde: "bg-verde-50 text-verde-700",
    neutro: "bg-canvas text-ink-muted",
    alerta: "bg-alerta-50 text-alerta-700",
    perigo: "bg-perigo-50 text-perigo-700",
    azul: "bg-brand-50 text-brand-700",
  } as const;
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cores[cor]}`}>{children}</span>;
}

export function SeloSituacao({ situacao }: { situacao: string }) {
  const ativa = situacao === "ativa" || situacao === "ativo";
  const rotulos: Record<string, string> = {
    ativa: "Ativa",
    ativo: "Ativo",
    inativa: "Inativa",
    suspensa: "Suspensa",
    suspenso: "Suspenso",
    pendente: "Pendente",
    aceito: "Aceito",
    cancelado: "Cancelado",
    expirado: "Expirado",
  };
  return <Selo cor={ativa ? "verde" : situacao === "pendente" ? "alerta" : "neutro"}>{rotulos[situacao] ?? situacao}</Selo>;
}

/**
 * Tabela responsiva: no celular, cada linha vira um cartão (o rótulo de cada
 * coluna aparece ao lado do valor).
 */
export function Tabela<T>({
  colunas,
  linhas,
  chave,
  vazio,
}: {
  colunas: { titulo: string; valor: (linha: T) => React.ReactNode; className?: string }[];
  linhas: T[];
  chave: (linha: T) => string;
  vazio: string;
}) {
  if (linhas.length === 0) {
    return <p className="rounded-xl border border-dashed border-line-strong bg-surface p-6 text-center text-sm text-ink-muted">{vazio}</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-cartao">
      <table className="w-full text-sm">
        <thead className="hidden bg-canvas text-left text-xs font-semibold tracking-wide text-ink-muted uppercase md:table-header-group">
          <tr>
            {colunas.map((c) => (
              <th key={c.titulo} className="px-4 py-3">
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {linhas.map((linha) => (
            <tr key={chave(linha)} className="block px-4 py-3 md:table-row md:p-0">
              {colunas.map((c) => (
                <td key={c.titulo} className={`flex gap-2 py-1 md:table-cell md:px-4 md:py-3 ${c.className ?? ""}`}>
                  <span className="w-28 shrink-0 text-xs font-medium text-ink-muted md:hidden">{c.titulo}</span>
                  <span className="min-w-0">{c.valor(linha)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Lista de rótulo e valor (dados de um registro). */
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

export function LinkTexto({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-medium text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

export function CarregandoPainel() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas" aria-busy="true">
      <p className="text-sm text-ink-muted">Carregando…</p>
    </div>
  );
}

export function Carregando() {
  return <p className="py-10 text-center text-sm text-ink-muted" aria-busy="true">Carregando…</p>;
}
