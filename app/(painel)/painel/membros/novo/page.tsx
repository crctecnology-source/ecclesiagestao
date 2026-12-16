import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { unidadesComNivelEmMembros } from "@/features/membros/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioMembro } from "../formulario";

export const metadata: Metadata = { title: "Novo membro" };

export default async function NovoMembroPage() {
  const { organizacao } = await exigirPermissao("membros", 2);
  const [unidades, editaveis] = await Promise.all([listarUnidades(organizacao.id), unidadesComNivelEmMembros(organizacao.id, 2)]);
  const permitidas = unidades.filter((u) => editaveis.has(u.id) && u.situacao === "ativa");
  if (permitidas.length === 0) notFound();
  return (
    <>
      <CabecalhoPagina titulo="Novo membro" descricao="Só o nome e a unidade são obrigatórios." />
      <Cartao className="max-w-3xl">
        <FormularioMembro unidades={permitidas} />
      </Cartao>
    </>
  );
}
