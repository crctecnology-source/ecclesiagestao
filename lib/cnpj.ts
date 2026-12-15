/**
 * CNPJ numérico e alfanumérico (Receita Federal): 12 caracteres 0-9/A-Z + 2 dígitos
 * verificadores. O valor de cada caractere é o código ASCII − 48.
 * A mesma regra existe no banco (eclesia.cnpj_valido); os testes conferem as duas.
 */

const PESOS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

function digito(texto: string, pesos: number[]): number {
  const soma = pesos.reduce((total, peso, i) => total + (texto.charCodeAt(i) - 48) * peso, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Remove pontuação e coloca em maiúsculas. */
export function limparCnpj(valor: string): string {
  return valor.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

/** Dígitos verificadores para os 12 primeiros caracteres. */
export function digitosVerificadores(base12: string): string {
  const base = limparCnpj(base12);
  if (!/^[0-9A-Z]{12}$/.test(base)) throw new Error("A base do CNPJ precisa ter 12 caracteres.");
  const dv1 = digito(base, PESOS_1);
  const dv2 = digito(base + dv1, PESOS_2);
  return `${dv1}${dv2}`;
}

export function cnpjValido(valor: string): boolean {
  const cnpj = limparCnpj(valor);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (/^(.)\1{13}$/.test(cnpj)) return false;
  return digitosVerificadores(cnpj.slice(0, 12)) === cnpj.slice(12);
}

/** 12ABC34501DE35 → 12.ABC.345/01DE-35 */
export function formatarCnpj(valor: string): string {
  const c = limparCnpj(valor);
  if (c.length !== 14) return valor;
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}
