import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { FormularioDenominacao } from "../formulario";

export const metadata: Metadata = { title: "Nova denominação" };

export default async function NovaDenominacaoPage() {
  await exigirAdminOrganizacao();
  return (
    <>
      <CabecalhoPagina titulo="Nova denominação" />
      <Cartao className="max-w-xl">
        <FormularioDenominacao />
      </Cartao>
    </>
  );
}
