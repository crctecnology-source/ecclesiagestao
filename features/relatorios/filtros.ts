/** Filtros do relatório de membros, a partir da URL (valores inválidos voltam ao padrão). */

export const SECOES_MEMBROS = ["resumo", "funcoes", "aniversariantes", "entradas", "saidas"] as const;
export type SecaoMembros = (typeof SECOES_MEMBROS)[number];

/** Data AAAA-MM-DD que existe no calendário (2026-02-30 não passa). */
function dataOk(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "1900-01-01" || v > "2999-12-31") return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export type FiltrosMembros = { inicio: string; fim: string; mes: number };

/** Padrão: de 1º de janeiro até hoje; aniversariantes do mês atual. */
export function filtrosDoRelatorio(parametros: { inicio?: string; fim?: string; mes?: string }, hoje: string): FiltrosMembros {
  let inicio = dataOk(parametros.inicio) ? parametros.inicio : `${hoje.slice(0, 4)}-01-01`;
  let fim = dataOk(parametros.fim) ? parametros.fim : hoje;
  if (inicio > fim) [inicio, fim] = [fim, inicio];
  const mes = Number(parametros.mes);
  return { inicio, fim, mes: Number.isInteger(mes) && mes >= 1 && mes <= 12 ? mes : Number(hoje.slice(5, 7)) };
}

export function parametrosDosFiltros(f: FiltrosMembros): string {
  return new URLSearchParams({ inicio: f.inicio, fim: f.fim, mes: String(f.mes) }).toString();
}
