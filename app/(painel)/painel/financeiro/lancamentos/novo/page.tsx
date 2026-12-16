import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto } from "@/components/ui/pagina";
import { listarCategorias, listarContas, unidadesComNivel } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { FormularioLancamento } from "../formulario";

export const metadata: Metadata = { title: "Novo lançamento" };

export default async function NovoLancamentoPage() {
  const { organizacao } = await exigirPermissao("financeiro", 2);
  const [unidades, contas, categorias, cnpjs, lancaveis] = await Promise.all([
    listarUnidades(organizacao.id),
    listarContas(organizacao.id),
    listarCategorias(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    unidadesComNivel(organizacao.id, 2),
  ]);
  if (lancaveis.size === 0) notFound();
  const permitidas = unidades.filter((u) => lancaveis.has(u.id) && u.situacao === "ativa");
  const comCnpj = permitidas.filter((u) => u.pessoa_juridica_id);
  const semCnpj = permitidas.filter((u) => !u.pessoa_juridica_id);
  const faltaCadastro = !contas.some((c) => c.situacao === "ativa") || !categorias.some((c) => c.situacao === "ativa");

  return (
    <>
      <CabecalhoPagina titulo="Novo lançamento" descricao="Registre uma receita ou despesa de uma unidade." />
      <div className="max-w-2xl space-y-4">
        {semCnpj.length > 0 && (
          <Aviso tipo="alerta">
            Sem CNPJ responsável, não é possível lançar em: {semCnpj.map((u) => u.nome).join(", ")}. Defina o CNPJ em Unidades.
          </Aviso>
        )}
        {faltaCadastro ? (
          <Aviso tipo="alerta">
            Antes do primeiro lançamento, cadastre ao menos uma <LinkTexto href="/painel/financeiro/contas">conta</LinkTexto> e uma{" "}
            <LinkTexto href="/painel/financeiro/categorias">categoria</LinkTexto> (quem tem administração do financeiro faz isso).
          </Aviso>
        ) : comCnpj.length === 0 ? (
          <Aviso tipo="alerta">Nenhuma unidade sua tem CNPJ responsável definido.</Aviso>
        ) : (
          <Cartao>
            <FormularioLancamento unidades={comCnpj} contas={contas} categorias={categorias} cnpjs={cnpjs} dataPadrao={hoje()} />
          </Cartao>
        )}
      </div>
    </>
  );
}
