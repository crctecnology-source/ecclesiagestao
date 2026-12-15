import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { listarDenominacoes } from "@/features/organizacao/consultas";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { FormularioDenominacao } from "../formulario";

export const metadata: Metadata = { title: "Editar denominação" };

export default async function EditarDenominacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirAdminOrganizacao(), params]);
  const denominacao = (await listarDenominacoes(organizacao.id)).find((d) => d.id === id);
  if (!denominacao) notFound();
  return (
    <>
      <CabecalhoPagina titulo="Editar denominação" descricao="Para deixar de usar, mude a situação para Inativa." />
      <Cartao className="max-w-xl">
        <FormularioDenominacao denominacao={denominacao} />
      </Cartao>
    </>
  );
}
