import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { igrejasAdministradas, listarDenominacoes, listarIgrejas } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioIgreja } from "../formulario";

export const metadata: Metadata = { title: "Editar igreja" };

export default async function EditarIgrejaPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("organizacional", 2), params]);
  const [igrejas, denominacoes, administradas] = await Promise.all([
    listarIgrejas(organizacao.id),
    listarDenominacoes(organizacao.id),
    igrejasAdministradas(organizacao.id, organizacao.adminOrganizacao),
  ]);
  const igreja = igrejas.find((i) => i.id === id);
  if (!igreja || !administradas.includes(id)) notFound();
  return (
    <>
      <CabecalhoPagina titulo="Editar igreja" descricao="Para deixar de usar, mude a situação para Inativa." />
      <Cartao className="max-w-xl">
        <FormularioIgreja igreja={igreja} denominacoes={denominacoes} />
      </Cartao>
    </>
  );
}
