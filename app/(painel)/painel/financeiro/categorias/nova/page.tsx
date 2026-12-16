import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioCategoria } from "../formulario";

export const metadata: Metadata = { title: "Nova categoria" };

export default async function NovaCategoriaPage() {
  await exigirPermissao("financeiro", 3);
  return (
    <>
      <CabecalhoPagina titulo="Nova categoria" />
      <Cartao className="max-w-xl">
        <FormularioCategoria />
      </Cartao>
    </>
  );
}
