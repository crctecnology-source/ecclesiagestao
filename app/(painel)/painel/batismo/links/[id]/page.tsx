import type { Metadata } from "next";
import { DetalheDoLink } from "@/components/links/telas";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { lerLink } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Link de inscrição" };

export default async function LinkBatismoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("batismo", 1), params]);
  const [link, unidades] = await Promise.all([lerLink(organizacao.id, id, "batismo"), listarUnidades(organizacao.id)]);
  return (
    <>
      <CabecalhoPagina titulo={link.titulo} descricao={unidades.find((u) => u.id === link.unidade_id)?.nome} />
      <DetalheDoLink organizacaoId={organizacao.id} finalidade="batismo" id={id} />
    </>
  );
}
