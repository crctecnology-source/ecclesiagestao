import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, Selo, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { listarPessoasJuridicas } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "CNPJs" };

export default async function CnpjsPage() {
  const { organizacao } = await exigirPermissao("organizacional", 1);
  const cnpjs = await listarPessoasJuridicas(organizacao.id);
  const admin = organizacao.adminOrganizacao;
  return (
    <>
      <CabecalhoPagina
        titulo="CNPJs"
        descricao="Pessoas jurídicas da organização. Cada CNPJ terá o próprio livro caixa; matriz e filiais são identificadas pela raiz do CNPJ."
        acao={admin ? { href: "/painel/cnpjs/novo", rotulo: "Novo CNPJ" } : undefined}
      />
      <Tabela
        linhas={cnpjs}
        chave={(c) => c.id}
        vazio={admin ? "Nenhum CNPJ cadastrado." : "Nenhum CNPJ ligado às unidades a que você tem acesso."}
        colunas={[
          {
            titulo: "CNPJ",
            valor: (c) => (admin ? <LinkTexto href={`/painel/cnpjs/${c.id}`}>{formatarCnpj(c.cnpj)}</LinkTexto> : formatarCnpj(c.cnpj)),
          },
          { titulo: "Razão social", valor: (c) => c.razao_social },
          { titulo: "Tipo", valor: (c) => <Selo cor={c.matriz ? "azul" : "neutro"}>{c.matriz ? "Matriz" : "Filial"}</Selo> },
          { titulo: "Cidade", valor: (c) => (c.cidade ? `${c.cidade}${c.uf ? `/${c.uf}` : ""}` : "—") },
          { titulo: "Situação", valor: (c) => <SeloSituacao situacao={c.situacao} /> },
        ]}
      />
    </>
  );
}
