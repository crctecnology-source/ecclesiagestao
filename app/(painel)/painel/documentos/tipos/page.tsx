import type { Metadata } from "next";
import { Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { criarTiposSugeridos } from "@/features/documentos/actions";
import { listarTipos } from "@/features/documentos/consultas";
import { textoValidade } from "@/features/documentos/schemas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuDocumentos } from "../comum";

export const metadata: Metadata = { title: "Tipos de documento" };

export default async function TiposDocumentoPage() {
  const { organizacao } = await exigirPermissao("documentos", 1);
  const tipos = await listarTipos(organizacao.id);
  const administra = pode(organizacao.permissoes, "documentos", 3);

  return (
    <>
      <CabecalhoPagina
        titulo="Documentos e licenças"
        descricao="Tipos de documento, comuns a toda a organização, com a validade padrão de cada um."
        acao={administra ? { href: "/painel/documentos/tipos/novo", rotulo: "Novo tipo" } : undefined}
      />
      <SubmenuDocumentos atual="tipos" />
      {administra && (
        <Cartao className="mb-4">
          <p className="mb-3 text-sm text-ink-muted">
            Para começar mais rápido, crie os tipos mais comuns em igrejas (alvará, AVCB, licença sanitária, estatuto, atas, certidões…). Os que já
            existirem não são duplicados. As validades sugeridas variam conforme o município: confira e ajuste.
          </p>
          <Formulario acao={criarTiposSugeridos} rotuloBotao="Criar tipos sugeridos" variante="secundario" />
        </Cartao>
      )}
      <Tabela
        linhas={tipos}
        chave={(t) => t.id}
        vazio="Nenhum tipo de documento cadastrado."
        colunas={[
          { titulo: "Tipo", valor: (t) => (administra ? <LinkTexto href={`/painel/documentos/tipos/${t.id}`}>{t.nome}</LinkTexto> : t.nome) },
          { titulo: "Validade padrão", valor: (t) => textoValidade(t.validade_quantidade, t.validade_unidade) },
          { titulo: "Situação", valor: (t) => <SeloSituacao situacao={t.situacao} /> },
        ]}
      />
    </>
  );
}
