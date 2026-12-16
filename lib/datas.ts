/**
 * Datas de calendário (sem hora) como texto "AAAA-MM-DD", no fuso de Brasília.
 * Com `cacheComponents`, só chamar `hoje()` depois de um acesso dinâmico
 * (sessão/cookies) e dentro de uma tela com `loading.tsx` (Suspense).
 */

const FORMATO_ISO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function hoje(): string {
  return FORMATO_ISO.format(new Date());
}

/** "2026-01-15" → "15/01/2026". */
export function formatarData(data: string): string {
  const [a, m, d] = data.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-01" ou "2026-01-01" → "janeiro de 2026". */
export function formatarMes(mes: string): string {
  const [a, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} de ${a}`;
}

/** Primeiro e último dia de um mês "AAAA-MM". */
export function limitesDoMes(mes: string): { inicio: string; fim: string } {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(ultimo).padStart(2, "0")}` };
}

/** Mês "AAAA-MM" deslocado n meses. */
export function deslocarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Valor de filtro "AAAA-MM" válido, ou o mês atual. */
export function mesDoFiltro(valor: string | string[] | undefined, padrao: string): string {
  return typeof valor === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor) && valor >= "2000-01" ? valor : padrao;
}

/** Primeira letra maiúscula ("novembro de 2026" → "Novembro de 2026"). */
export function comMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

/** Soma (ou subtrai) dias a uma data "AAAA-MM-DD". */
export function deslocarDias(data: string, n: number): string {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
