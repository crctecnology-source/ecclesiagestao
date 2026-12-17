import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioTipo } from "../formulario";

export const metadata: Metadata = { title: "Novo tipo de documento" };

export default async function NovoTipoPage() {
  await exigirPermissao("documentos", 3);
  return (
    <>
      <CabecalhoPagina titulo="Novo tipo de documento" />
      <Cartao className="max-w-xl">
        <FormularioTipo />
      </Cartao>
    </>
  );
}
