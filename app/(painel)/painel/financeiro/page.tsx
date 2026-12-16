import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoPagina, Cartao, LinkTexto, Selo, Tabela } from "@/components/ui/pagina";
import {
  LIMITE_LISTA_LANCAMENTOS,
  listarCategorias,
  listarContas,
  listarLancamentos,
  unidadesComNivel,
} from "@/features/financeiro/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { comMaiuscula, deslocarMes, formatarData, formatarMes, hoje, limitesDoMes, mesDoFiltro } from "@/lib/datas";
import { formatarCentavos } from "@/lib/dinheiro";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuFinanceiro, Valor } from "./submenu";

export const metadata: Metadata = { title: "Financeiro" };

type Filtros = { mes?: string; unidade?: string; tipo?: string; conta?: string };

const classeFiltro = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink";

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<Filtros> }) {
  const [{ organizacao }, filtros] = await Promise.all([exigirPermissao("financeiro", 1), searchParams]);
  const mes = mesDoFiltro(filtros.mes, hoje().slice(0, 7));
  const { inicio, fim } = limitesDoMes(mes);
  const uuid = /^[0-9a-f-]{36}$/;
  const unidadeId = filtros.unidade && uuid.test(filtros.unidade) ? filtros.unidade : undefined;
  const contaId = filtros.conta && uuid.test(filtros.conta) ? filtros.conta : undefined;
  const tipo = filtros.tipo === "receita" || filtros.tipo === "despesa" ? filtros.tipo : undefined;

  const [lancamentos, unidades, categorias, contas, lancaveis] = await Promise.all([
    listarLancamentos(organizacao.id, { inicio, fim, unidadeId, tipo, contaId }),
    listarUnidades(organizacao.id),
    listarCategorias(organizacao.id),
    listarContas(organizacao.id),
    unidadesComNivel(organizacao.id, 2),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const nomeConta = new Map(contas.map((c) => [c.id, c.nome]));

  const ativos = lancamentos.filter((l) => l.situacao === "ativo");
  const receitas = ativos.filter((l) => l.tipo === "receita").reduce((s, l) => s + l.valor, 0);
  const despesas = ativos.filter((l) => l.tipo === "despesa").reduce((s, l) => s + l.valor, 0);
  const comFiltro = (mudanca: Partial<Filtros>) => {
    const p = new URLSearchParams();
    const final = { mes, unidade: unidadeId, tipo, conta: contaId, ...mudanca };
    for (const [k, v] of Object.entries(final)) if (v) p.set(k, v);
    return `/painel/financeiro?${p.toString()}`;
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Financeiro"
        descricao="Receitas e despesas de cada unidade, no livro caixa do CNPJ responsável por ela."
        acao={lancaveis.size > 0 ? { href: "/painel/financeiro/lancamentos/novo", rotulo: "Novo lançamento" } : undefined}
      />
      <SubmenuFinanceiro atual="lancamentos" />

      <form method="get" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Mês</span>
          <input type="month" name="mes" defaultValue={mes} className={classeFiltro} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Unidade</span>
          <select name="unidade" defaultValue={unidadeId ?? ""} className={classeFiltro}>
            <option value="">Todas</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Tipo</span>
          <select name="tipo" defaultValue={tipo ?? ""} className={classeFiltro}>
            <option value="">Receitas e despesas</option>
            <option value="receita">Receitas</option>
            <option value="despesa">Despesas</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Conta</span>
          <select name="conta" defaultValue={contaId ?? ""} className={classeFiltro}>
            <option value="">Todas</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className="h-10 flex-1 rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900">
            Filtrar
          </button>
        </div>
      </form>

      <div className="mb-4 flex items-center justify-between text-sm">
        <Link href={comFiltro({ mes: deslocarMes(mes, -1) })} className="font-medium text-brand-700 hover:underline">
          ← Mês anterior
        </Link>
        <span className="font-semibold text-ink">{comMaiuscula(formatarMes(mes))}</span>
        <Link href={comFiltro({ mes: deslocarMes(mes, 1) })} className="font-medium text-brand-700 hover:underline">
          Próximo mês →
        </Link>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Cartao>
          <p className="text-xs font-medium text-ink-muted uppercase">Receitas</p>
          <p className="mt-1 text-xl">
            <Valor tipo="receita">{formatarCentavos(receitas)}</Valor>
          </p>
        </Cartao>
        <Cartao>
          <p className="text-xs font-medium text-ink-muted uppercase">Despesas</p>
          <p className="mt-1 text-xl">
            <Valor tipo="despesa">{formatarCentavos(despesas)}</Valor>
          </p>
        </Cartao>
        <Cartao>
          <p className="text-xs font-medium text-ink-muted uppercase">Resultado do período</p>
          <p className="mt-1 text-xl">
            <Valor tipo="saldo" centavos={receitas - despesas}>
              {formatarCentavos(receitas - despesas)}
            </Valor>
          </p>
        </Cartao>
      </div>

      {lancamentos.length >= LIMITE_LISTA_LANCAMENTOS && (
        <p className="mb-3 text-sm text-alerta-700">
          Mostrando os {LIMITE_LISTA_LANCAMENTOS} lançamentos mais recentes. Use os filtros para ver os demais; os totais acima consideram só os listados.
        </p>
      )}

      <Tabela
        linhas={lancamentos}
        chave={(l) => l.id}
        vazio="Nenhum lançamento neste período."
        colunas={[
          { titulo: "Data", valor: (l) => formatarData(l.data) },
          {
            titulo: "Descrição",
            valor: (l) => (
              <span className={l.situacao === "cancelado" ? "line-through opacity-70" : ""}>
                <LinkTexto href={`/painel/financeiro/lancamentos/${l.id}`}>{l.descricao}</LinkTexto>
              </span>
            ),
          },
          { titulo: "Categoria", valor: (l) => nomeCategoria.get(l.categoria_id) ?? "—" },
          { titulo: "Unidade", valor: (l) => nomeUnidade.get(l.unidade_id) ?? "—" },
          { titulo: "Conta", valor: (l) => nomeConta.get(l.conta_id) ?? "—" },
          {
            titulo: "Valor",
            className: "md:text-right",
            valor: (l) =>
              l.situacao === "cancelado" ? (
                <Selo>Cancelado</Selo>
              ) : (
                <Valor tipo={l.tipo}>{(l.tipo === "despesa" ? "- " : "") + formatarCentavos(l.valor)}</Valor>
              ),
          },
        ]}
      />
    </>
  );
}
