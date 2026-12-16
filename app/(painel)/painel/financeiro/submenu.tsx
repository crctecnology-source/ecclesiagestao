import Link from "next/link";

/** Abas do módulo financeiro (todas exigem só consulta; cada tela limita as ações pelo nível). */
export function SubmenuFinanceiro({ atual }: { atual: "lancamentos" | "contas" | "categorias" | "fechamentos" | "relatorio" }) {
  const abas = [
    { chave: "lancamentos", href: "/painel/financeiro", rotulo: "Lançamentos" },
    { chave: "contas", href: "/painel/financeiro/contas", rotulo: "Contas" },
    { chave: "categorias", href: "/painel/financeiro/categorias", rotulo: "Categorias" },
    { chave: "fechamentos", href: "/painel/financeiro/fechamentos", rotulo: "Fechamentos" },
    { chave: "relatorio", href: "/painel/financeiro/relatorio", rotulo: "Relatório" },
  ];
  return (
    <nav aria-label="Seções do financeiro" className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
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

/** Valor com a cor do tipo (receita em verde, despesa em vermelho). */
export function Valor({ centavos, tipo, children }: { centavos?: number; tipo?: "receita" | "despesa" | "saldo"; children: React.ReactNode }) {
  const cor =
    tipo === "receita" ? "text-verde-700" : tipo === "despesa" ? "text-perigo-700" : centavos !== undefined && centavos < 0 ? "text-perigo-700" : "text-ink";
  return <span className={`font-medium tabular-nums whitespace-nowrap ${cor}`}>{children}</span>;
}
