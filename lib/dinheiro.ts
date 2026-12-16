/**
 * Dinheiro na aplicação: sempre em centavos inteiros (number seguro até 2^53).
 * No banco: numeric(14,2), lido e gravado como TEXTO ("1234.56"), para nunca
 * passar por ponto flutuante.
 */

export const LIMITE_CENTAVOS = 99_999_999_999_999; // 999.999.999.999,99 (numeric 14,2)

/**
 * Lê o valor digitado ("1.234,56", "1234,56", "1234.56", "R$ 10") e devolve
 * centavos, ou null se não for um valor válido. Ponto como milhar só no
 * formato brasileiro; com vírgula, a vírgula é o separador decimal.
 */
export function textoParaCentavos(texto: string): number | null {
  let t = texto.replace(/\s|R\$/g, "");
  if (t === "") return null;
  const negativo = t.startsWith("-");
  if (negativo) t = t.slice(1);
  if (t.includes(",")) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return null;
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (!/^\d+(\.\d{1,2})?$/.test(t)) {
    // Sem vírgula: aceita só ponto decimal com até 2 casas ("1234.5").
    if (!/^\d{1,3}(\.\d{3})+$/.test(t)) return null;
    t = t.replace(/\./g, "");
  }
  const [inteiro, fracao = ""] = t.split(".");
  const centavos = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos) || centavos > LIMITE_CENTAVOS) return null;
  return negativo ? -centavos : centavos;
}

/** Valor do banco ("1234.56", "-89.9", "10") em centavos. */
export function decimalParaCentavos(valor: string | number | null | undefined): number {
  if (valor === null || valor === undefined || valor === "") return 0;
  const texto = String(valor).trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
  if (!m) throw new Error(`Valor monetário inválido: ${texto}`);
  const centavos = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -centavos : centavos;
}

/** Centavos no formato do banco ("1234.56"). */
export function centavosParaDecimal(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) throw new Error("Centavos inválidos.");
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Centavos para exibir: "R$ 1.234,56". */
export function formatarCentavos(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  const inteiro = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sinal}R$ ${inteiro},${String(abs % 100).padStart(2, "0")}`;
}

/** Centavos para preencher um campo de formulário: "1234,56". */
export function centavosParaCampo(centavos: number): string {
  return centavosParaDecimal(centavos).replace(".", ",");
}
