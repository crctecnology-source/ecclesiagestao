import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerPessoaJuridica } from "@/features/organizacao/consultas";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { FormularioCnpj } from "../formulario";

export const metadata: Metadata = { title: "Editar CNPJ" };

export default async function EditarCnpjPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirAdminOrganizacao(), params]);
  const pj = await lerPessoaJuridica(organizacao.id, id);
  return (
    <>
      <CabecalhoPagina titulo="Editar CNPJ" descricao="Para deixar de usar, mude a situação para Inativa." />
      <Cartao className="max-w-2xl">
        <FormularioCnpj pj={pj} />
      </Cartao>
    </>
  );
}
