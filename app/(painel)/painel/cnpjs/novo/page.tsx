import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { FormularioCnpj } from "../formulario";

export const metadata: Metadata = { title: "Novo CNPJ" };

export default async function NovoCnpjPage() {
  await exigirAdminOrganizacao();
  return (
    <>
      <CabecalhoPagina titulo="Novo CNPJ" />
      <Cartao className="max-w-2xl">
        <FormularioCnpj />
      </Cartao>
    </>
  );
}
