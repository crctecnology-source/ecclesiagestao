import Link from "next/link";
import { notFound } from "next/navigation";
import { TextoCopiavel } from "@/components/ui/copiar";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { Cartao, LinkTexto, Selo, Tabela } from "@/components/ui/pagina";
import { listarUnidades } from "@/features/organizacao/consultas";
import { criarLink, desativarLink } from "@/features/secretaria/actions";
import { lerLink, listarLinks, situacaoDoLink, unidadesComNivel } from "@/features/secretaria/consultas";
import { FINALIDADES, type Finalidade } from "@/features/secretaria/links";
import { deslocarDias, formatarData, hoje } from "@/lib/datas";
import { origemDoSite } from "@/lib/origem";

/**
 * Telas de links públicos, usadas pela secretaria digital (cadastro) e pelo
 * batismo (inscrição). A permissão vem do módulo da finalidade; a página que
 * usa estas telas confere o nível mínimo antes.
 */

export const SELO_LINK = {
  aberto: <Selo cor="verde">Recebendo</Selo>,
  expirado: <Selo>Expirado</Selo>,
  esgotado: <Selo cor="alerta">Limite atingido</Selo>,
  desativado: <Selo>Desativado</Selo>,
} as const;

/** Data (AAAA-MM-DD) de um instante, no fuso de Brasília. */
export function diaEmBrasilia(instante: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(instante));
}

/** Unidades em que o usuário cria links desta finalidade. */
export async function unidadesQueCriamLinks(organizacaoId: string, finalidade: Finalidade): Promise<Set<string>> {
  return unidadesComNivel(organizacaoId, FINALIDADES[finalidade].modulo, 2);
}

export async function ListaDeLinks({ organizacaoId, finalidade }: { organizacaoId: string; finalidade: Finalidade }) {
  const base = FINALIDADES[finalidade].base;
  const [links, unidades] = await Promise.all([listarLinks(organizacaoId, finalidade), listarUnidades(organizacaoId)]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  return (
    <Tabela
      linhas={links}
      chave={(l) => l.id}
      vazio="Nenhum link criado."
      colunas={[
        { titulo: "Título", valor: (l) => <LinkTexto href={`${base}/links/${l.id}`}>{l.titulo}</LinkTexto> },
        { titulo: "Unidade", valor: (l) => nomeUnidade.get(l.unidade_id) ?? "—" },
        { titulo: "Vale até", valor: (l) => formatarData(diaEmBrasilia(l.expira_em)) },
        { titulo: "Envios", valor: (l) => (l.limite_envios ? `${l.envios} de ${l.limite_envios}` : String(l.envios)) },
        { titulo: "Situação", valor: (l) => SELO_LINK[situacaoDoLink(l)] },
      ]}
    />
  );
}

export async function FormularioNovoLink({ organizacaoId, finalidade }: { organizacaoId: string; finalidade: Finalidade }) {
  const [unidades, editaveis] = await Promise.all([listarUnidades(organizacaoId), unidadesQueCriamLinks(organizacaoId, finalidade)]);
  const permitidas = unidades.filter((u) => editaveis.has(u.id) && u.situacao === "ativa");
  if (permitidas.length === 0) notFound();
  const dataHoje = hoje();
  return (
    <Cartao className="max-w-xl">
      <Formulario acao={criarLink.bind(null, finalidade)} rotuloBotao="Criar link">
        <Campo nome="titulo" rotulo="Título" required maxLength={120} defaultValue={FINALIDADES[finalidade].tituloPadrao} dica="Aparece no topo do formulário." />
        <Selecao
          nome="unidadeId"
          rotulo="Unidade"
          required
          vazio="Selecione"
          opcoes={permitidas.map((u) => ({ valor: u.id, rotulo: u.nome }))}
          defaultValue={permitidas.length === 1 ? permitidas[0].id : ""}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            nome="validoAte"
            rotulo="Vale até"
            type="date"
            required
            min={deslocarDias(dataHoje, 1)}
            max={deslocarDias(dataHoje, 365)}
            defaultValue={deslocarDias(dataHoje, 30)}
            dica="No máximo 1 ano."
          />
          <Campo nome="limiteEnvios" rotulo="Limite de envios" inputMode="numeric" dica="Opcional. Em branco = sem limite." />
        </div>
      </Formulario>
    </Cartao>
  );
}

export async function DetalheDoLink({ organizacaoId, finalidade, id }: { organizacaoId: string; finalidade: Finalidade; id: string }) {
  const config = FINALIDADES[finalidade];
  const [link, editaveis, origem] = await Promise.all([lerLink(organizacaoId, id, finalidade), unidadesQueCriamLinks(organizacaoId, finalidade), origemDoSite()]);
  const situacao = situacaoDoLink(link);
  const endereco = `${origem}/formulario/${link.codigo}`;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {SELO_LINK[situacao]}
        <Link href={`${config.base}/links`} className="text-sm font-medium text-brand-700 hover:underline">
          Voltar aos links
        </Link>
      </div>
      <div className="max-w-2xl space-y-4">
        {link.situacao === "ativo" && (
          <Cartao titulo="Endereço do formulário">
            <p className="mb-3 text-sm text-ink-muted">
              Envie este link por WhatsApp, e-mail ou publique onde a igreja preferir. Quem tiver o link pode enviar {config.envio}.
            </p>
            <TextoCopiavel valor={endereco} />
          </Cartao>
        )}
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
            <p className="mb-3 text-sm text-ink-muted">O link para de receber envios na hora. Isso não pode ser desfeito; se precisar, crie outro link.</p>
            <Formulario acao={desativarLink.bind(null, finalidade, link.id)} rotuloBotao="Desativar link" variante="perigo" />
          </Cartao>
        )}
      </div>
    </>
  );
}
