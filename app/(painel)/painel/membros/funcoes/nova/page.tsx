import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioFuncao } from "../formulario";

export const metadata: Metadata = { title: "Nova função ministerial" };

export default async function NovaFuncaoPage() {
  await exigirPermissao("membros", 3);
  return (
    <>
      <CabecalhoPagina titulo="Nova função ministerial" />
      <Cartao className="max-w-xl">
        <FormularioFuncao />
      </Cartao>
    </>
  );
}
