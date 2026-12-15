import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerUnidade, listarIgrejas, listarPessoasJuridicas, listarUnidades, unidadesEditaveis } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioUnidade } from "../formulario";

export const metadata: Metadata = { title: "Editar unidade" };

export default async function EditarUnidadePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("organizacional", 2), params]);
  const [unidade, igrejas, unidades, cnpjs, editaveis] = await Promise.all([
    lerUnidade(organizacao.id, id),
    listarIgrejas(organizacao.id),
    listarUnidades(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    unidadesEditaveis(organizacao.id),
  ]);
  if (!editaveis.has(unidade.id)) notFound();
  return (
    <>
      <CabecalhoPagina titulo="Editar unidade" descricao="Para deixar de usar, mude a situação para Inativa." />
      <Cartao className="max-w-2xl">
        <FormularioUnidade unidade={unidade} igrejas={igrejas} unidades={unidades} cnpjs={cnpjs} />
      </Cartao>
    </>
  );
}
