import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerCategoria } from "@/features/financeiro/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioCategoria } from "../formulario";

export const metadata: Metadata = { title: "Editar categoria" };

export default async function EditarCategoriaPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("financeiro", 3), params]);
  const categoria = await lerCategoria(organizacao.id, id);
  return (
    <>
      <CabecalhoPagina titulo="Editar categoria" descricao="Para deixar de usar, mude a situação para Inativa. Os lançamentos antigos continuam com ela." />
      <Cartao className="max-w-xl">
        <FormularioCategoria categoria={categoria} />
      </Cartao>
    </>
  );
}
