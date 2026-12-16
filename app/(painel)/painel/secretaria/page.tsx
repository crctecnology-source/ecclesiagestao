import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoPagina, LinkTexto, Selo, Tabela } from "@/components/ui/pagina";
import { contarPendentes, listarSolicitacoes } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuSecretaria } from "./submenu";

export const metadata: Metadata = { title: "Secretaria digital" };

const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const SITUACOES = [
  { valor: "pendente", rotulo: "Pendentes" },
  { valor: "aprovada", rotulo: "Aprovadas" },
  { valor: "recusada", rotulo: "Recusadas" },
] as const;

export default async function SecretariaPage({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const [{ organizacao }, filtros] = await Promise.all([exigirPermissao("secretaria", 1), searchParams]);
  const situacao = SITUACOES.some((s) => s.valor === filtros.situacao) ? (filtros.situacao as string) : "pendente";
  const analisa = pode(organizacao.permissoes, "secretaria", 2);

  if (!analisa) {
    return (
      <>
        <CabecalhoPagina titulo="Secretaria digital" descricao="Cadastros enviados pelo público por meio de links." />
        <SubmenuSecretaria atual="solicitacoes" />
        <p className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-ink-muted">
          As solicitações têm dados pessoais e ficam visíveis só para quem pode analisá-las. Você pode ver os links públicos.
        </p>
      </>
    );
  }

  const [solicitacoes, pendentes, unidades] = await Promise.all([
    listarSolicitacoes(organizacao.id, situacao),
    contarPendentes(organizacao.id),
    listarUnidades(organizacao.id),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));

  return (
    <>
      <CabecalhoPagina
        titulo="Secretaria digital"
        descricao="Cadastros enviados pelo público. Ninguém vira membro sem a aprovação de alguém da igreja."
      />
      <SubmenuSecretaria atual="solicitacoes" pendentes={pendentes} />
      <nav aria-label="Filtrar por situação" className="mb-4 flex flex-wrap gap-2">
        {SITUACOES.map((s) => (
          <Link
            key={s.valor}
            href={`/painel/secretaria?situacao=${s.valor}`}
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
        linhas={solicitacoes}
        chave={(s) => s.id}
        vazio={situacao === "pendente" ? "Nenhuma solicitação aguardando análise." : "Nenhuma solicitação nesta situação."}
        colunas={[
          { titulo: "Nome", valor: (s) => <LinkTexto href={`/painel/secretaria/solicitacoes/${s.id}`}>{s.nome}</LinkTexto> },
          { titulo: "Unidade", valor: (s) => nomeUnidade.get(s.unidade_id) ?? "—" },
          { titulo: "Enviada em", valor: (s) => formatoMomento.format(new Date(s.criado_em)) },
          {
            titulo: "Situação",
            valor: (s) =>
              s.situacao === "pendente" ? <Selo cor="alerta">Pendente</Selo> : s.situacao === "aprovada" ? <Selo cor="verde">Aprovada</Selo> : <Selo>Recusada</Selo>,
          },
        ]}
      />
    </>
  );
}
