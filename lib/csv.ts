/**
 * CSV para planilhas em português: separador ";" e BOM para o Excel reconhecer
 * o UTF-8. Células que começam com = + - @ (ou tabulação/retorno) recebem um
 * apóstrofo na frente, para a planilha não as executar como fórmula.
 */
export type ColunaCsv<T> = { titulo: string; valor: (linha: T) => string | number | null | undefined };

export function celulaCsv(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return "";
  let texto = String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function paraCsv<T>(linhas: T[], colunas: ColunaCsv<T>[]): string {
  const cabecalho = colunas.map((c) => celulaCsv(c.titulo)).join(";");
  const corpo = linhas.map((l) => colunas.map((c) => celulaCsv(c.valor(l))).join(";"));
  return "﻿" + [cabecalho, ...corpo].join("\r\n") + "\r\n";
}
