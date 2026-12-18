import type { Metadata } from "next";
import Link from "next/link";
import { Aviso } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { listarIgrejas, listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { MODULOS, ROTULO_NIVEL, nivelEm } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Início" };

const NOME_MODULO: Record<(typeof MODULOS)[number], string> = {
  organizacional: "Estrutura organizacional",
  usuarios: "Usuários e permissões",
  financeiro: "Financeiro",
  documentos: "Documentos e licenças",
  membros: "Membros",
  secretaria: "Secretaria digital",
  batismo: "Batismo",
  transferencias: "Transferências",
  notificacoes: "Notificações",
  relatorios: "Relatórios",
  auditoria: "Auditoria",
};

export default async function InicioPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { organizacao, usuario } = await exigirOrganizacao();
  const [igrejas, unidades, cnpjs, { senha }] = await Promise.all([
    listarIgrejas(organizacao.id),
    listarUnidades(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    searchParams,
  ]);

  const indicadores = [
    { rotulo: "Igrejas ativas", valor: igrejas.filter((i) => i.situacao === "ativa").length, href: "/painel/igrejas" },
    { rotulo: "Unidades ativas", valor: unidades.filter((u) => u.situacao === "ativa").length, href: "/painel/unidades" },
    { rotulo: "CNPJs ativos", valor: cnpjs.filter((c) => c.situacao === "ativa").length, href: "/painel/cnpjs" },
  ];

  return (
    <>
      <CabecalhoPagina titulo={`Olá, ${usuario.nome.split(" ")[0]}`} descricao={`${organizacao.nome} · ${organizacao.papelNome}`} />
      {senha === "alterada" && (
        <div className="mb-6">
          <Aviso tipo="sucesso">Senha alterada com sucesso.</Aviso>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {indicadores.map((i) => (
          <Link key={i.rotulo} href={i.href} className="rounded-xl border border-line bg-surface p-5 shadow-cartao hover:border-brand-300">
            <p className="text-sm text-ink-muted">{i.rotulo}</p>
            <p className="mt-1 text-3xl font-semibold text-brand-800">{i.valor}</p>
          </Link>
        ))}
      </div>

      <Cartao titulo="Seu acesso nesta organização" className="mt-6">
        <p className="mb-4 text-sm text-ink-muted">
          Nível máximo por módulo, considerando as unidades a que você tem acesso. Os módulos marcados como
          &ldquo;próximas fases&rdquo; ainda não têm telas.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {MODULOS.map((m) => {
            const nivel = nivelEm(organizacao.permissoes, m);
            const disponivel = m === "organizacional" || m === "usuarios" || m === "auditoria" || m === "financeiro" || m === "membros" || m === "secretaria" || m === "batismo" || m === "documentos" || m === "transferencias" || m === "notificacoes";
            return (
              <li key={m} className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-sm">
                <span>
                  {NOME_MODULO[m]}
                  {!disponivel && <span className="ml-2 text-xs text-ink-muted">(próximas fases)</span>}
                </span>
                <span className={nivel > 0 ? "font-medium text-verde-700" : "text-ink-muted"}>{ROTULO_NIVEL[nivel]}</span>
              </li>
            );
          })}
        </ul>
      </Cartao>
    </>
  );
}
