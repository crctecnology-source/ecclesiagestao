import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerTipo } from "@/features/documentos/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioTipo } from "../formulario";

export const metadata: Metadata = { title: "Editar tipo de documento" };

export default async function EditarTipoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("documentos", 3), params]);
  const tipo = await lerTipo(organizacao.id, id);
  return (
    <>
      <CabecalhoPagina
        titulo="Editar tipo de documento"
        descricao="Mudar a validade padrão não altera as versões já registradas. Para deixar de usar, mude para Inativo."
      />
      <Cartao className="max-w-xl">
        <FormularioTipo tipo={tipo} />
      </Cartao>
    </>
  );
}
