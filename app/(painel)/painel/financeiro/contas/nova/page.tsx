import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { cnpjsComNivel } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas } from "@/features/organizacao/consultas";
import { hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioConta } from "../formulario";

export const metadata: Metadata = { title: "Nova conta" };

export default async function NovaContaPage() {
  const { organizacao } = await exigirPermissao("financeiro", 3);
  const [cnpjs, administrados] = await Promise.all([listarPessoasJuridicas(organizacao.id), cnpjsComNivel(organizacao.id, 3)]);
  const permitidos = cnpjs.filter((c) => administrados.has(c.id) && c.situacao === "ativa");
  if (permitidos.length === 0) notFound();
  return (
    <>
      <CabecalhoPagina titulo="Nova conta" descricao="Um caixa ou conta bancária de um CNPJ." />
      <Cartao className="max-w-2xl">
        <FormularioConta cnpjs={permitidos} dataPadrao={`${hoje().slice(0, 7)}-01`} />
      </Cartao>
    </>
  );
}
