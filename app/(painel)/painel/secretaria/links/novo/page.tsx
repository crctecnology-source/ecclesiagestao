import type { Metadata } from "next";
import { FormularioNovoLink } from "@/components/links/telas";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { FINALIDADES } from "@/features/secretaria/links";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo link público" };

export default async function NovoLinkPage() {
  const { organizacao } = await exigirPermissao("secretaria", 2);
  return (
    <>
      <CabecalhoPagina titulo="Novo link público" descricao={FINALIDADES.cadastro.descricaoNovo} />
      <FormularioNovoLink organizacaoId={organizacao.id} finalidade="cadastro" />
    </>
  );
}
