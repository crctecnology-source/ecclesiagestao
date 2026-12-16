import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { cnpjsComNivel, lerConta } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioConta } from "../formulario";

export const metadata: Metadata = { title: "Editar conta" };

export default async function EditarContaPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("financeiro", 3), params]);
  const [conta, cnpjs, administrados] = await Promise.all([
    lerConta(organizacao.id, id),
    listarPessoasJuridicas(organizacao.id),
    cnpjsComNivel(organizacao.id, 3),
  ]);
  if (!administrados.has(conta.pessoa_juridica_id)) notFound();
  return (
    <>
      <CabecalhoPagina
        titulo="Editar conta"
        descricao="Para deixar de usar, mude a situação para Inativa. O saldo inicial só muda se não houver mês fechado depois dele."
      />
      <Cartao className="max-w-2xl">
        <FormularioConta conta={conta} cnpjs={cnpjs} dataPadrao={conta.data_saldo_inicial} />
      </Cartao>
    </>
  );
}
