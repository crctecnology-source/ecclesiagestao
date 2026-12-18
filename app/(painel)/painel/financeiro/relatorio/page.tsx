import type { Metadata } from "next";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { listarCategorias, listarContas, resumoFinanceiro, saldosDasContas, type LinhaResumo } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { formatarData, hoje, limitesDoMes } from "@/lib/datas";
import { formatarCentavos } from "@/lib/dinheiro";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuFinanceiro, Valor } from "../submenu";
import { BotaoImprimir } from "@/components/ui/imprimir";

export const metadata: Metadata = { title: "Relatório financeiro" };

const dataOk = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "2000-01-01" && v <= "2999-12-31";
const classeFiltro = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink";

function somar(linhas: LinhaResumo[], tipo: "receita" | "despesa") {
  return linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.total, 0);
}

/** Totais por chave (categoria ou unidade), do maior para o menor. */
function agrupar(linhas: LinhaResumo[], chave: (l: LinhaResumo) => string) {
  const mapa = new Map<string, number>();
  for (const l of linhas) mapa.set(chave(l), (mapa.get(chave(l)) ?? 0) + l.total);
  return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
}

export default async function RelatorioPage({ searchParams }: { searchParams: Promise<{ inicio?: string; fim?: string }> }) {
  const [{ organizacao }, filtro] = await Promise.all([exigirPermissao("financeiro", 1), searchParams]);
  const doMes = limitesDoMes(hoje().slice(0, 7));
  let inicio = dataOk(filtro.inicio) ? filtro.inicio : doMes.inicio;
  let fim = dataOk(filtro.fim) ? filtro.fim : doMes.fim;
  if (inicio > fim) [inicio, fim] = [fim, inicio];

  const [resumo, saldos, unidades, categorias, contas, cnpjs] = await Promise.all([
    resumoFinanceiro(organizacao.id, inicio, fim),
    saldosDasContas(organizacao.id, fim),
    listarUnidades(organizacao.id),
    listarCategorias(organizacao.id),
    listarContas(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const idsCnpj = new Set([...resumo.map((l) => l.pessoa_juridica_id), ...contas.map((c) => c.pessoa_juridica_id)]);
  const cnpjsDoRelatorio = cnpjs.filter((c) => idsCnpj.has(c.id));
  const receitas = somar(resumo, "receita");
  const despesas = somar(resumo, "despesa");

  return (
    <>
      <CabecalhoPagina titulo="Financeiro" descricao="Relatório consolidado por CNPJ, categoria e unidade (lançamentos cancelados não entram)." />
      <SubmenuFinanceiro atual="relatorio" />

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3 print:hidden" aria-label="Período">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">De</span>
          <input type="date" name="inicio" defaultValue={inicio} className={classeFiltro} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Até</span>
          <input type="date" name="fim" defaultValue={fim} className={classeFiltro} />
        </label>
        <button type="submit" className="h-10 rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900">
          Gerar
        </button>
        <BotaoImprimir />
      </form>

      <div className="space-y-6">
        <Cartao>
          <h2 className="text-lg font-semibold text-ink">
            {organizacao.nome} — {formatarData(inicio)} a {formatarData(fim)}
          </h2>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <p>
              Receitas: <Valor tipo="receita">{formatarCentavos(receitas)}</Valor>
            </p>
            <p>
              Despesas: <Valor tipo="despesa">{formatarCentavos(despesas)}</Valor>
            </p>
            <p>
              Resultado:{" "}
              <Valor tipo="saldo" centavos={receitas - despesas}>
                {formatarCentavos(receitas - despesas)}
              </Valor>
            </p>
          </div>
          {!organizacao.adminOrganizacao && (
            <p className="mt-3 text-xs text-ink-muted">Considera só os lançamentos das unidades que você acessa.</p>
          )}
        </Cartao>

        {cnpjsDoRelatorio.length === 0 && <p className="text-sm text-ink-muted">Nenhum movimento ou conta no período.</p>}

        {cnpjsDoRelatorio.map((pj) => {
          const linhas = resumo.filter((l) => l.pessoa_juridica_id === pj.id);
          const rec = somar(linhas, "receita");
          const desp = somar(linhas, "despesa");
          const contasDoCnpj = contas.filter((c) => c.pessoa_juridica_id === pj.id);
          return (
            <Cartao key={pj.id} className="break-inside-avoid">
              <h2 className="text-base font-semibold text-ink">
                {formatarCnpj(pj.cnpj)} — {pj.razao_social}
              </h2>
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                {(["receita", "despesa"] as const).map((tipo) => (
                  <div key={tipo}>
                    <h3 className="mb-2 text-sm font-semibold text-ink">{tipo === "receita" ? "Receitas por categoria" : "Despesas por categoria"}</h3>
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-line">
                        {agrupar(
                          linhas.filter((l) => l.tipo === tipo),
                          (l) => l.categoria_id,
                        ).map(([id, total]) => (
                          <tr key={id}>
                            <td className="py-1.5">{nomeCategoria.get(id) ?? "—"}</td>
                            <td className="py-1.5 text-right">
                              <Valor tipo={tipo}>{formatarCentavos(total)}</Valor>
                            </td>
                          </tr>
                        ))}
                        <tr className="font-semibold">
                          <td className="py-1.5">Total</td>
                          <td className="py-1.5 text-right">
                            <Valor tipo={tipo}>{formatarCentavos(tipo === "receita" ? rec : desp)}</Valor>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>

              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-ink">Por unidade</h3>
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-ink-muted">
                      <tr>
                        <th className="py-1 font-medium">Unidade</th>
                        <th className="py-1 text-right font-medium">Receitas</th>
                        <th className="py-1 text-right font-medium">Despesas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {[...new Set(linhas.map((l) => l.unidade_id))].map((u) => {
                        const daUnidade = linhas.filter((l) => l.unidade_id === u);
                        return (
                          <tr key={u}>
                            <td className="py-1.5">{nomeUnidade.get(u) ?? "—"}</td>
                            <td className="py-1.5 text-right">
                              <Valor tipo="receita">{formatarCentavos(somar(daUnidade, "receita"))}</Valor>
                            </td>
                            <td className="py-1.5 text-right">
                              <Valor tipo="despesa">{formatarCentavos(somar(daUnidade, "despesa"))}</Valor>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-ink">Saldo das contas em {formatarData(fim)}</h3>
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-line">
                      {contasDoCnpj.map((c) => {
                        const saldo = saldos.get(c.id) ?? c.saldoInicial;
                        return (
                          <tr key={c.id}>
                            <td className="py-1.5">{c.nome}</td>
                            <td className="py-1.5 text-right">
                              <Valor tipo="saldo" centavos={saldo}>
                                {formatarCentavos(saldo)}
                              </Valor>
                            </td>
                          </tr>
                        );
                      })}
                      {contasDoCnpj.length === 0 && (
                        <tr>
                          <td className="py-1.5 text-ink-muted">Nenhuma conta visível.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="mt-4 text-sm">
                Resultado do CNPJ no período:{" "}
                <Valor tipo="saldo" centavos={rec - desp}>
                  {formatarCentavos(rec - desp)}
                </Valor>
              </p>
            </Cartao>
          );
        })}
      </div>
    </>
  );
}
