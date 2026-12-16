import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, Tabela } from "@/components/ui/pagina";
import { listarLinks, situacaoDoLink, unidadesComNivel } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { formatarData } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuSecretaria } from "../submenu";
import { SELO_LINK, diaEmBrasilia } from "./comum";

export const metadata: Metadata = { title: "Links públicos" };

export default async function LinksPage() {
  const { organizacao } = await exigirPermissao("secretaria", 1);
  const [links, unidades, editaveis] = await Promise.all([
    listarLinks(organizacao.id),
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "secretaria", 2),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  return (
    <>
      <CabecalhoPagina
        titulo="Secretaria digital"
        descricao="Links para as pessoas enviarem o próprio cadastro. Cada envio fica pendente até alguém aprovar."
        acao={editaveis.size > 0 ? { href: "/painel/secretaria/links/novo", rotulo: "Novo link" } : undefined}
      />
      <SubmenuSecretaria atual="links" />
      <Tabela
        linhas={links}
        chave={(l) => l.id}
        vazio="Nenhum link criado."
        colunas={[
          { titulo: "Título", valor: (l) => <LinkTexto href={`/painel/secretaria/links/${l.id}`}>{l.titulo}</LinkTexto> },
          { titulo: "Unidade", valor: (l) => nomeUnidade.get(l.unidade_id) ?? "—" },
          { titulo: "Vale até", valor: (l) => formatarData(diaEmBrasilia(l.expira_em)) },
          { titulo: "Envios", valor: (l) => (l.limite_envios ? `${l.envios} de ${l.limite_envios}` : String(l.envios)) },
          { titulo: "Situação", valor: (l) => SELO_LINK[situacaoDoLink(l)] },
        ]}
      />
    </>
  );
}
