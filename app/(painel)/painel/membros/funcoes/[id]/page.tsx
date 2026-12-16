import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerFuncaoMinisterial } from "@/features/membros/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioFuncao } from "../formulario";

export const metadata: Metadata = { title: "Editar função ministerial" };

export default async function EditarFuncaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("membros", 3), params]);
  const funcao = await lerFuncaoMinisterial(organizacao.id, id);
  return (
    <>
      <CabecalhoPagina titulo="Editar função ministerial" descricao="Para deixar de usar, mude a situação para Inativa. O histórico dos membros continua." />
      <Cartao className="max-w-xl">
        <FormularioFuncao funcao={funcao} />
      </Cartao>
    </>
  );
}
