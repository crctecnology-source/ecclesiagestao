import type { Metadata } from "next";
import { ListaDeLinks, unidadesQueCriamLinks } from "@/components/links/telas";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { FINALIDADES } from "@/features/secretaria/links";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuSecretaria } from "../submenu";

export const metadata: Metadata = { title: "Links públicos" };

export default async function LinksPage() {
  const { organizacao } = await exigirPermissao("secretaria", 1);
  const editaveis = await unidadesQueCriamLinks(organizacao.id, "cadastro");
  return (
    <>
      <CabecalhoPagina
        titulo={FINALIDADES.cadastro.titulo}
        descricao={FINALIDADES.cadastro.descricaoLista}
        acao={editaveis.size > 0 ? { href: "/painel/secretaria/links/novo", rotulo: "Novo link" } : undefined}
      />
      <SubmenuSecretaria atual="links" />
      <ListaDeLinks organizacaoId={organizacao.id} finalidade="cadastro" />
    </>
  );
}
