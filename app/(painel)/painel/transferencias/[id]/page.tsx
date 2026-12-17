import type { Metadata } from "next";
import Link from "next/link";
import { classesDeBotao } from "@/components/ui/botao";
import { Aviso, Campo, Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Dados, LinkTexto } from "@/components/ui/pagina";
import { nomesDeUsuarios } from "@/features/batismo/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { aceitarTransferencia, cancelarTransferencia, recusarTransferencia } from "@/features/transferencias/actions";
import { dadosParaDecidir, lerTransferencia, unidadesDaOrganizacao } from "@/features/transferencias/consultas";
import { formatarData } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { SELO_TRANSFERENCIA, destinoDa, formatoMomento, nomeDaUnidade } from "../comum";

export const metadata: Metadata = { title: "Transferência" };

const DECISAO: Record<string, string> = { concluida: "Aceita", recusada: "Recusada", cancelada: "Cancelada" };

export default async function TransferenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("transferencias", 1), params]);
  const t = await lerTransferencia(organizacao.id, id);
  const [unidades, editaveis, nomes] = await Promise.all([
    unidadesDaOrganizacao(organizacao.id),
    unidadesComNivel(organizacao.id, "transferencias", 2),
    nomesDeUsuarios([t.criado_por, t.decidido_por]),
  ]);
  const mapa = new Map(unidades.map((u) => [u.id, u]));
  const pendente = t.situacao === "pendente";
  const decideDestino = pendente && !!t.unidade_destino_id && editaveis.has(t.unidade_destino_id);
  const cancelaOrigem = pendente && editaveis.has(t.unidade_origem_id);
  const dados = pendente && (decideDestino || cancelaOrigem) ? await dadosParaDecidir(t.id) : null;
  // Nomes de usuários de outra unidade não são visíveis (RLS); nesse caso mostra a unidade de quem agiu.
  const autor = (u: string | null, unidade: string | null) => (u ? nomes.get(u) ?? `usuário de ${nomeDaUnidade(mapa, unidade)}` : "—");

  return (
    <>
      <CabecalhoPagina titulo={t.nome_membro} descricao={t.tipo === "interna" ? "Transferência entre unidades" : "Saída para outra igreja"} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {SELO_TRANSFERENCIA[t.situacao]}
        {t.tipo === "externa" && (
          <Link href={`/painel/transferencias/${t.id}/carta`} className={classesDeBotao("secundario")}>
            Carta de transferência
          </Link>
        )}
      </div>
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Cartao titulo="Pedido">
            <Dados
              linhas={[
                ["De", nomeDaUnidade(mapa, t.unidade_origem_id)],
                ["Para", destinoDa(t, mapa)],
                ["Observação", t.observacao ?? "—"],
                [t.tipo === "interna" ? "Pedido" : "Registrado", `${formatoMomento.format(new Date(t.criado_em))} por ${autor(t.criado_por, t.unidade_origem_id)}`],
                ...(t.decidido_em && t.tipo === "interna"
                  ? ([[DECISAO[t.situacao] ?? "Decisão", `${formatoMomento.format(new Date(t.decidido_em))} por ${autor(t.decidido_por, t.situacao === "cancelada" ? t.unidade_origem_id : t.unidade_destino_id)}`]] as [string, string][])
                  : []),
                ...(t.data_transferencia ? ([["Data da transferência", formatarData(t.data_transferencia)]] as [string, string][]) : []),
                ...(t.motivo_recusa ? ([["Motivo da recusa", t.motivo_recusa]] as [string, string][]) : []),
              ]}
            />
          </Cartao>
          {dados && (
            <Cartao titulo="Dados básicos do membro">
              <Dados
                linhas={[
                  ["Nascimento", dados.data_nascimento ? formatarData(dados.data_nascimento) : "—"],
                  ["Batismo", dados.data_batismo ? formatarData(dados.data_batismo) : "—"],
                  ["Membro desde", dados.membro_desde ? formatarData(dados.membro_desde) : "—"],
                ]}
              />
              <p className="mt-3 text-xs text-ink-muted">A ficha completa fica visível para o destino depois de aceitar, quando o membro já é da unidade.</p>
            </Cartao>
          )}
          {t.situacao === "concluida" && t.tipo === "interna" && (
            <p className="text-sm">
              <LinkTexto href={`/painel/membros/${t.membro_id}`}>Abrir a ficha do membro</LinkTexto>{" "}
              <span className="text-ink-muted">(visível para quem tem acesso aos membros da unidade de destino)</span>
            </p>
          )}
        </div>
        {(decideDestino || cancelaOrigem) && (
          <div className="space-y-4">
            {decideDestino && (
              <>
                <Cartao titulo="Aceitar">
                  <p className="mb-3 text-sm text-ink-muted">O membro passa para {nomeDaUnidade(mapa, t.unidade_destino_id)} hoje, e as funções em exercício são encerradas.</p>
                  <Formulario acao={aceitarTransferencia.bind(null, t.id, t.membro_id)} rotuloBotao="Aceitar transferência" />
                </Cartao>
                <Cartao titulo="Recusar">
                  <Formulario acao={recusarTransferencia.bind(null, t.id, t.membro_id)} rotuloBotao="Recusar transferência" variante="perigo">
                    <Campo nome="motivo" rotulo="Motivo" required maxLength={500} />
                  </Formulario>
                </Cartao>
              </>
            )}
            {cancelaOrigem && (
              <Cartao titulo="Cancelar pedido">
                <p className="mb-3 text-sm text-ink-muted">Para quem pediu, se o membro desistiu ou o destino foi escolhido errado.</p>
                <Formulario acao={cancelarTransferencia.bind(null, t.id, t.membro_id)} rotuloBotao="Cancelar pedido" variante="secundario" />
              </Cartao>
            )}
          </div>
        )}
        {pendente && !decideDestino && !cancelaOrigem && (
          <Aviso tipo="alerta">Aguardando a decisão de quem edita transferências na unidade de destino.</Aviso>
        )}
      </div>
      <p className="mt-6 text-sm">
        <LinkTexto href="/painel/transferencias">Voltar às transferências</LinkTexto>
      </p>
    </>
  );
}
