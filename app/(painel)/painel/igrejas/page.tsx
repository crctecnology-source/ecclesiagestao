import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { igrejasAdministradas, listarDenominacoes, listarIgrejas, listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Igrejas" };

export default async function IgrejasPage() {
  const { organizacao } = await exigirPermissao("organizacional", 1);
  const [igrejas, denominacoes, unidades, administradas] = await Promise.all([
    listarIgrejas(organizacao.id),
    listarDenominacoes(organizacao.id),
    listarUnidades(organizacao.id),
    igrejasAdministradas(organizacao.id, organizacao.adminOrganizacao),
  ]);
  const nomeDenominacao = new Map(denominacoes.map((d) => [d.id, d.sigla ?? d.nome]));
  const editavel = new Set(administradas);

  return (
    <>
      <CabecalhoPagina
        titulo="Igrejas"
        descricao="Cada igreja reúne sua sede, filiais, congregações e pontos de pregação."
        acao={organizacao.adminOrganizacao ? { href: "/painel/igrejas/nova", rotulo: "Nova igreja" } : undefined}
      />
      <Tabela
        linhas={igrejas}
        chave={(i) => i.id}
        vazio="Nenhuma igreja cadastrada."
        colunas={[
          { titulo: "Igreja", valor: (i) => (editavel.has(i.id) ? <LinkTexto href={`/painel/igrejas/${i.id}`}>{i.nome}</LinkTexto> : i.nome) },
          { titulo: "Denominação", valor: (i) => (i.denominacao_id ? nomeDenominacao.get(i.denominacao_id) ?? "—" : "Independente") },
          { titulo: "Unidades visíveis", valor: (i) => unidades.filter((u) => u.igreja_id === i.id).length },
          { titulo: "Situação", valor: (i) => <SeloSituacao situacao={i.situacao} /> },
        ]}
      />
    </>
  );
}
