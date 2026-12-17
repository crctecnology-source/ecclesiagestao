import type { Metadata } from "next";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto } from "@/components/ui/pagina";
import { criarDocumento } from "@/features/documentos/actions";
import { alcanceDocumentos, listarTipos } from "@/features/documentos/consultas";
import { textoValidade } from "@/features/documentos/schemas";
import { listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo documento" };

export default async function NovoDocumentoPage() {
  const { organizacao } = await exigirPermissao("documentos", 2);
  const [tipos, unidades, cnpjs, alcance] = await Promise.all([
    listarTipos(organizacao.id),
    listarUnidades(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    alcanceDocumentos(organizacao.id, 2),
  ]);
  const tiposAtivos = tipos.filter((t) => t.situacao === "ativo");
  const donos = [
    ...unidades.filter((u) => u.situacao === "ativa" && alcance.unidades.has(u.id)).map((u) => ({ valor: `unidade:${u.id}`, rotulo: `Unidade: ${u.nome}` })),
    ...cnpjs.filter((p) => alcance.cnpjs.has(p.id)).map((p) => ({ valor: `cnpj:${p.id}`, rotulo: `CNPJ: ${p.razao_social} (${formatarCnpj(p.cnpj)})` })),
  ];

  return (
    <>
      <CabecalhoPagina
        titulo="Novo documento"
        descricao="Cadastre o documento e, na tela seguinte, registre a versão atual com os arquivos e a validade."
      />
      <Cartao className="max-w-xl">
        {tiposAtivos.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nenhum tipo de documento ativo. Peça a quem administra os documentos para cadastrar os tipos em{" "}
            <LinkTexto href="/painel/documentos/tipos">Tipos de documento</LinkTexto>.
          </p>
        ) : donos.length === 0 ? (
          <p className="text-sm text-ink-muted">Você não tem permissão de edição de documentos em nenhuma unidade ou CNPJ.</p>
        ) : (
          <Formulario acao={criarDocumento} rotuloBotao="Cadastrar documento">
            <Selecao
              nome="tipoId"
              rotulo="Tipo"
              required
              vazio="Escolha o tipo"
              opcoes={tiposAtivos.map((t) => ({ valor: t.id, rotulo: `${t.nome} (${textoValidade(t.validade_quantidade, t.validade_unidade).toLowerCase()})` }))}
            />
            <Campo nome="titulo" rotulo="Título" required maxLength={160} dica="Ex.: Alvará de funcionamento — Templo central." />
            <Selecao
              nome="dono"
              rotulo="Pertence a"
              required
              vazio="Escolha a unidade ou o CNPJ"
              opcoes={donos}
              dica="Documentos da pessoa jurídica (estatuto, certidões) ficam no CNPJ; os do imóvel (alvará, AVCB) na unidade. Isso não muda depois."
            />
            <Campo nome="observacoes" rotulo="Observações" maxLength={1000} />
          </Formulario>
        )}
      </Cartao>
    </>
  );
}
