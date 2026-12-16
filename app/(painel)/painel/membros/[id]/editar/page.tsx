import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { lerDadosPessoais, lerMembro, unidadesComNivelEmMembros } from "@/features/membros/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioMembro } from "../../formulario";

export const metadata: Metadata = { title: "Editar membro" };

export default async function EditarMembroPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("membros", 2), params]);
  const [membro, unidades, editaveis] = await Promise.all([
    lerMembro(organizacao.id, id),
    listarUnidades(organizacao.id),
    unidadesComNivelEmMembros(organizacao.id, 2),
  ]);
  if (!editaveis.has(membro.unidade_id)) notFound();
  const dados = await lerDadosPessoais(membro.id);
  const igreja = unidades.find((u) => u.id === membro.unidade_id)?.igreja_id;
  const permitidas = unidades.filter(
    (u) => u.id === membro.unidade_id || (editaveis.has(u.id) && u.situacao === "ativa" && u.igreja_id === igreja),
  );
  return (
    <>
      <CabecalhoPagina titulo="Editar membro" descricao={membro.nome} />
      <Cartao className="max-w-3xl">
        <FormularioMembro membro={membro} dados={dados} unidades={permitidas} />
      </Cartao>
    </>
  );
}
