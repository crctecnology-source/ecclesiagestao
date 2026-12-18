import type { Metadata } from "next";
import { Aviso, Campo, Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Selo } from "@/components/ui/pagina";
import { cancelarLancamento, enviarComprovante, confirmarComprovante, removerComprovante } from "@/features/financeiro/actions";
import {
  lerLancamento,
  listarAnexos,
  listarCategorias,
  listarContas,
  listarFechamentos,
  mesDaData,
  mesesFechados,
  unidadesComNivel,
} from "@/features/financeiro/consultas";
import { listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { formatarData, formatarMes } from "@/lib/datas";
import { formatarCentavos } from "@/lib/dinheiro";
import { FORMAS_PAGAMENTO, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { Valor } from "../../submenu";
import { FormularioLancamento } from "../formulario";

export const metadata: Metadata = { title: "Lançamento" };

const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function tamanho(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default async function LancamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("financeiro", 1), params]);
  const lancamento = await lerLancamento(organizacao.id, id);
  const [anexos, unidades, contas, categorias, cnpjs, fechamentos, lancaveis] = await Promise.all([
    listarAnexos(lancamento.id),
    listarUnidades(organizacao.id),
    listarContas(organizacao.id),
    listarCategorias(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    listarFechamentos(organizacao.id),
    unidadesComNivel(organizacao.id, 2),
  ]);
  const fechado = mesesFechados(fechamentos).has(`${lancamento.pessoa_juridica_id}|${mesDaData(lancamento.data)}`);
  const ativo = lancamento.situacao === "ativo";
  const editavel = ativo && !fechado && lancaveis.has(lancamento.unidade_id);
  const unidade = unidades.find((u) => u.id === lancamento.unidade_id);
  const pj = cnpjs.find((c) => c.id === lancamento.pessoa_juridica_id);
  const unidadesDoForm = unidades.filter(
    (u) => u.id === lancamento.unidade_id || (lancaveis.has(u.id) && u.situacao === "ativa" && u.pessoa_juridica_id),
  );

  const dados: [string, React.ReactNode][] = [
    ["Tipo", lancamento.tipo === "receita" ? "Receita" : "Despesa"],
    ["Valor", <Valor key="v" tipo={lancamento.tipo}>{formatarCentavos(lancamento.valor)}</Valor>],
    ["Data", formatarData(lancamento.data)],
    ["Categoria", categorias.find((c) => c.id === lancamento.categoria_id)?.nome ?? "—"],
    ["Unidade", unidade?.nome ?? "—"],
    ["CNPJ (livro caixa)", pj ? `${formatarCnpj(pj.cnpj)} — ${pj.razao_social}` : "—"],
    ["Conta", contas.find((c) => c.id === lancamento.conta_id)?.nome ?? "—"],
    ["Forma de pagamento", lancamento.forma_pagamento ? rotuloDe(FORMAS_PAGAMENTO, lancamento.forma_pagamento) : "—"],
    ["Documento", lancamento.documento ?? "—"],
    ["Observação", lancamento.observacao ?? "—"],
  ];

  return (
    <>
      <CabecalhoPagina titulo={lancamento.descricao} descricao={`Lançado em ${formatoMomento.format(new Date(lancamento.criado_em))}`} />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {!ativo && (
            <Aviso tipo="alerta">
              Lançamento cancelado{lancamento.cancelado_em ? ` em ${formatoMomento.format(new Date(lancamento.cancelado_em))}` : ""}. Motivo:{" "}
              {lancamento.motivo_cancelamento}
            </Aviso>
          )}
          {ativo && fechado && (
            <Aviso tipo="alerta">O mês de {formatarMes(lancamento.data)} está fechado para este CNPJ; o lançamento não pode ser alterado.</Aviso>
          )}
          <Cartao titulo="Dados">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              {dados.map(([rotulo, valor]) => (
                <div key={rotulo} className="contents">
                  <dt className="text-ink-muted">{rotulo}</dt>
                  <dd className="font-medium text-ink">{valor}</dd>
                </div>
              ))}
            </dl>
          </Cartao>

          <Cartao titulo="Comprovantes">
            {anexos.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum comprovante anexado.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {anexos.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      {/* Rota que gera um link temporário do Storage (não é navegação do app). */}
                      <a href={`/painel/financeiro/comprovantes/${a.id}`} target="_blank" rel="noopener" className="font-medium break-all text-brand-700 hover:underline">
                        {a.nome_arquivo}
                      </a>
                      <span className="ml-2 text-xs text-ink-muted">{tamanho(a.tamanho)}</span>
                    </span>
                    {editavel && (
                      <Formulario acao={removerComprovante.bind(null, a.id, lancamento.id)} rotuloBotao="Remover" variante="perigo" className="flex items-center gap-2" />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editavel && (
              <div className="mt-4 border-t border-line pt-4">
                <Formulario
                  acao={enviarComprovante.bind(null, lancamento.id)}
                  envioDireto={{ campo: "arquivo", confirmar: confirmarComprovante.bind(null, lancamento.id) }}
                  rotuloBotao="Anexar comprovante"
                  variante="secundario"
                >
                  <Campo nome="arquivo" rotulo="Arquivo" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" dica="PDF, JPG, PNG ou WEBP, até 5 MB." />
                </Formulario>
              </div>
            )}
          </Cartao>
        </div>

        {editavel && (
          <div className="space-y-4">
            <Cartao titulo="Corrigir lançamento">
              <FormularioLancamento
                lancamento={lancamento}
                unidades={unidadesDoForm}
                contas={contas}
                categorias={categorias}
                cnpjs={cnpjs}
                dataPadrao={lancamento.data}
              />
            </Cartao>
            <Cartao titulo="Cancelar lançamento">
              <p className="mb-3 text-sm text-ink-muted">
                Lançamentos não são excluídos. O cancelado continua visível, sai dos totais e o motivo fica registrado.
              </p>
              <Formulario acao={cancelarLancamento.bind(null, lancamento.id)} rotuloBotao="Cancelar lançamento" variante="perigo">
                <Campo nome="motivo" rotulo="Motivo" required maxLength={500} placeholder="Ex.: lançado em duplicidade" />
              </Formulario>
            </Cartao>
          </div>
        )}
        {!editavel && ativo && !fechado && <Selo>Somente consulta</Selo>}
      </div>
    </>
  );
}
