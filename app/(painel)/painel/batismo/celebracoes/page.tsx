import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, Tabela } from "@/components/ui/pagina";
import { listarCelebracoes } from "@/features/batismo/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { SELO_CELEBRACAO, SubmenuBatismo, quando } from "../comum";

export const metadata: Metadata = { title: "Celebrações de batismo" };

export default async function CelebracoesPage() {
  const { organizacao } = await exigirPermissao("batismo", 1);
  const [celebracoes, unidades, editaveis] = await Promise.all([
    listarCelebracoes(organizacao.id),
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "batismo", 2),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  return (
    <>
      <CabecalhoPagina
        titulo="Batismo"
        descricao="Celebrações de batismo. Os candidatos aprovados são agendados numa celebração e o batismo é registrado a partir da data dela."
        acao={editaveis.size > 0 ? { href: "/painel/batismo/celebracoes/nova", rotulo: "Nova celebração" } : undefined}
      />
      <SubmenuBatismo atual="celebracoes" />
      <Tabela
        linhas={celebracoes}
        chave={(c) => c.id}
        vazio="Nenhuma celebração criada."
        colunas={[
          { titulo: "Data", valor: (c) => <LinkTexto href={`/painel/batismo/celebracoes/${c.id}`}>{quando(c)}</LinkTexto> },
          { titulo: "Unidade", valor: (c) => nomeUnidade.get(c.unidade_id) ?? "—" },
          { titulo: "Local", valor: (c) => c.local ?? "—" },
          { titulo: "Situação", valor: (c) => SELO_CELEBRACAO[c.situacao] },
        ]}
      />
    </>
  );
}
