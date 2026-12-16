import Link from "next/link";

/** Abas da secretaria digital. */
export function SubmenuSecretaria({ atual, pendentes }: { atual: "solicitacoes" | "links"; pendentes?: number }) {
  const abas = [
    { chave: "solicitacoes", href: "/painel/secretaria", rotulo: pendentes ? `Solicitações (${pendentes})` : "Solicitações" },
    { chave: "links", href: "/painel/secretaria/links", rotulo: "Links públicos" },
  ];
  return (
    <nav aria-label="Seções da secretaria digital" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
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
