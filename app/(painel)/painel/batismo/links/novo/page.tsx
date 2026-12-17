import type { Metadata } from "next";
import { FormularioNovoLink } from "@/components/links/telas";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { FINALIDADES } from "@/features/secretaria/links";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo link de inscrição" };

export default async function NovoLinkBatismoPage() {
  const { organizacao } = await exigirPermissao("batismo", 2);
  return (
    <>
      <CabecalhoPagina titulo="Novo link de inscrição" descricao={FINALIDADES.batismo.descricaoNovo} />
      <FormularioNovoLink organizacaoId={organizacao.id} finalidade="batismo" />
    </>
  );
}
