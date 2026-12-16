import type { Metadata } from "next";
import { Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { criarFuncoesSugeridas } from "@/features/membros/actions";
import { listarFuncoesMinisteriais } from "@/features/membros/consultas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuMembros } from "../submenu";

export const metadata: Metadata = { title: "Funções ministeriais" };

export default async function FuncoesPage() {
  const { organizacao } = await exigirPermissao("membros", 1);
  const funcoes = await listarFuncoesMinisteriais(organizacao.id);
  const administra = pode(organizacao.permissoes, "membros", 3);
  return (
    <>
      <CabecalhoPagina
        titulo="Membros"
        descricao="Funções ministeriais da organização (pastor, presbítero, diácono…)."
        acao={administra ? { href: "/painel/membros/funcoes/nova", rotulo: "Nova função" } : undefined}
      />
      <SubmenuMembros atual="funcoes" />
      {administra && (
        <Cartao className="mb-4">
          <p className="mb-3 text-sm text-ink-muted">
            Crie as funções mais comuns de uma vez. As que já existirem não são duplicadas, e você pode renomear ou inativar qualquer uma.
          </p>
          <Formulario acao={criarFuncoesSugeridas} rotuloBotao="Criar funções sugeridas" variante="secundario" />
        </Cartao>
      )}
      <Tabela
        linhas={funcoes}
        chave={(f) => f.id}
        vazio="Nenhuma função cadastrada."
        colunas={[
          { titulo: "Função", valor: (f) => (administra ? <LinkTexto href={`/painel/membros/funcoes/${f.id}`}>{f.nome}</LinkTexto> : f.nome) },
          { titulo: "Situação", valor: (f) => <SeloSituacao situacao={f.situacao} /> },
        ]}
      />
    </>
  );
}
