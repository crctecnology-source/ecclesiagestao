import type { Metadata } from "next";
import { Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { criarCategoriasSugeridas } from "@/features/financeiro/actions";
import { listarCategorias } from "@/features/financeiro/consultas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuFinanceiro } from "../submenu";

export const metadata: Metadata = { title: "Categorias financeiras" };

export default async function CategoriasPage() {
  const { organizacao } = await exigirPermissao("financeiro", 1);
  const categorias = await listarCategorias(organizacao.id);
  const administra = pode(organizacao.permissoes, "financeiro", 3);

  return (
    <>
      <CabecalhoPagina
        titulo="Financeiro"
        descricao="Categorias de receita e despesa, comuns a toda a organização."
        acao={administra ? { href: "/painel/financeiro/categorias/nova", rotulo: "Nova categoria" } : undefined}
      />
      <SubmenuFinanceiro atual="categorias" />
      {administra && (
        <Cartao className="mb-4">
          <p className="mb-3 text-sm text-ink-muted">
            Para começar mais rápido, crie as categorias mais comuns em igrejas (dízimos, ofertas, aluguel, energia…). As que já existirem não são
            duplicadas, e você pode renomear ou inativar qualquer uma depois.
          </p>
          <Formulario acao={criarCategoriasSugeridas} rotuloBotao="Criar categorias sugeridas" variante="secundario" />
        </Cartao>
      )}
      <Tabela
        linhas={categorias}
        chave={(c) => c.id}
        vazio="Nenhuma categoria cadastrada."
        colunas={[
          { titulo: "Categoria", valor: (c) => (administra ? <LinkTexto href={`/painel/financeiro/categorias/${c.id}`}>{c.nome}</LinkTexto> : c.nome) },
          { titulo: "Tipo", valor: (c) => (c.tipo === "receita" ? "Receita" : "Despesa") },
          { titulo: "Situação", valor: (c) => <SeloSituacao situacao={c.situacao} /> },
        ]}
      />
    </>
  );
}
