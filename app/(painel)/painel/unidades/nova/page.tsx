import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { igrejasAdministradas, listarIgrejas, listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioUnidade } from "../formulario";

export const metadata: Metadata = { title: "Nova unidade" };

export default async function NovaUnidadePage() {
  const { organizacao } = await exigirPermissao("organizacional", 2);
  const [igrejas, unidades, cnpjs, administradas] = await Promise.all([
    listarIgrejas(organizacao.id),
    listarUnidades(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    igrejasAdministradas(organizacao.id, organizacao.adminOrganizacao),
  ]);
  if (administradas.length === 0) notFound();
  const permitidas = igrejas.filter((i) => administradas.includes(i.id));
  return (
    <>
      <CabecalhoPagina titulo="Nova unidade" />
      <Cartao className="max-w-2xl">
        <FormularioUnidade igrejas={permitidas} unidades={unidades.filter((u) => administradas.includes(u.igreja_id))} cnpjs={cnpjs} />
      </Cartao>
    </>
  );
}
