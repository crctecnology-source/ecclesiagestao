import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { exigirPermissao } from "@/lib/sessao";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Relatórios" };

export default async function RelatoriosPage() {
  const { organizacao } = await exigirPermissao("relatorios", 1);
  const relatorios = [
    {
      href: "/painel/relatorios/membros",
      titulo: "Membros",
      descricao: "Totais por unidade, entradas e saídas no período, batismos, funções ministeriais e aniversariantes do mês.",
      visivel: pode(organizacao.permissoes, "membros", 1),
    },
    {
      href: "/painel/financeiro/relatorio",
      titulo: "Financeiro",
      descricao: "Receitas, despesas e saldos por CNPJ, categoria e unidade.",
      visivel: pode(organizacao.permissoes, "financeiro", 1),
    },
  ].filter((r) => r.visivel);

  return (
    <>
      <CabecalhoPagina titulo="Relatórios" descricao="Cada relatório mostra só as unidades que você já pode ver no módulo de origem." />
      {relatorios.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-ink-muted">Nenhum relatório disponível para o seu acesso.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {relatorios.map((r) => (
            <li key={r.href}>
              <Link href={r.href} className="block h-full rounded-2xl border border-line bg-surface p-5 hover:border-brand-600">
                <p className="font-semibold text-brand-800">{r.titulo}</p>
                <p className="mt-1 text-sm text-ink-muted">{r.descricao}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
