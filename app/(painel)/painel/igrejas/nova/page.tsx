import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { listarDenominacoes } from "@/features/organizacao/consultas";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { FormularioIgreja } from "../formulario";

export const metadata: Metadata = { title: "Nova igreja" };

export default async function NovaIgrejaPage() {
  const { organizacao } = await exigirAdminOrganizacao();
  const denominacoes = await listarDenominacoes(organizacao.id);
  return (
    <>
      <CabecalhoPagina titulo="Nova igreja" descricao="Depois de salvar, cadastre a sede em Unidades." />
      <Cartao className="max-w-xl">
        <FormularioIgreja denominacoes={denominacoes} />
      </Cartao>
    </>
  );
}
