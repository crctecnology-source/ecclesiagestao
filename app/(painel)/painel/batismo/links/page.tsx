import type { Metadata } from "next";
import { ListaDeLinks, unidadesQueCriamLinks } from "@/components/links/telas";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { FINALIDADES } from "@/features/secretaria/links";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuBatismo } from "../comum";

export const metadata: Metadata = { title: "Links de inscrição para o batismo" };

export default async function LinksBatismoPage() {
  const { organizacao } = await exigirPermissao("batismo", 1);
  const editaveis = await unidadesQueCriamLinks(organizacao.id, "batismo");
  return (
    <>
      <CabecalhoPagina
        titulo={FINALIDADES.batismo.titulo}
        descricao={FINALIDADES.batismo.descricaoLista}
        acao={editaveis.size > 0 ? { href: "/painel/batismo/links/novo", rotulo: "Novo link" } : undefined}
      />
      <SubmenuBatismo atual="links" />
      <ListaDeLinks organizacaoId={organizacao.id} finalidade="batismo" />
    </>
  );
}
