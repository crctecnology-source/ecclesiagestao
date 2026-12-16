import type { Metadata } from "next";
import Link from "next/link";
import { TextoCopiavel } from "@/components/ui/copiar";
import { Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { desativarLink } from "@/features/secretaria/actions";
import { lerLink, situacaoDoLink, unidadesComNivel } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { formatarData } from "@/lib/datas";
import { origemDoSite } from "@/lib/origem";
import { exigirPermissao } from "@/lib/sessao";
import { SELO_LINK, diaEmBrasilia } from "../comum";

export const metadata: Metadata = { title: "Link público" };

export default async function LinkPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("secretaria", 1), params]);
  const [link, unidades, editaveis, origem] = await Promise.all([
    lerLink(organizacao.id, id),
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "secretaria", 2),
    origemDoSite(),
  ]);
  const situacao = situacaoDoLink(link);
  const endereco = `${origem}/formulario/${link.codigo}`;
  return (
    <>
      <CabecalhoPagina titulo={link.titulo} descricao={unidades.find((u) => u.id === link.unidade_id)?.nome} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {SELO_LINK[situacao]}
        <Link href="/painel/secretaria/links" className="text-sm font-medium text-brand-700 hover:underline">
          Voltar aos links
        </Link>
      </div>
      <div className="max-w-2xl space-y-4">
        <Cartao titulo="Endereço do formulário">
          <p className="mb-3 text-sm text-ink-muted">Envie este link por WhatsApp, e-mail ou publique onde a igreja preferir. Quem tiver o link pode enviar um cadastro.</p>
          <TextoCopiavel valor={endereco} />
        </Cartao>
        <Cartao titulo="Detalhes">
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-ink-muted">Vale até</dt>
            <dd className="font-medium text-ink">{formatarData(diaEmBrasilia(link.expira_em))} (fim do dia)</dd>
            <dt className="text-ink-muted">Envios</dt>
            <dd className="font-medium text-ink">{link.limite_envios ? `${link.envios} de ${link.limite_envios}` : `${link.envios} (sem limite)`}</dd>
          </dl>
        </Cartao>
        {editaveis.has(link.unidade_id) && link.situacao === "ativo" && (
          <Cartao titulo="Desativar">
            <p className="mb-3 text-sm text-ink-muted">O link para de receber cadastros na hora. Isso não pode ser desfeito; se precisar, crie outro link.</p>
            <Formulario acao={desativarLink.bind(null, link.id)} rotuloBotao="Desativar link" variante="perigo" />
          </Cartao>
        )}
      </div>
    </>
  );
}
