/**
 * CPF: 9 dígitos + 2 verificadores. A mesma regra existe no banco
 * (eclesia.cpf_valido); os testes conferem as duas.
 */

export function limparCpf(valor: string): string {
  return valor.replace(/\D/g, "");
}

function digito(numeros: string, pesoInicial: number): number {
  let soma = 0;
  for (let i = 0; i < numeros.length; i++) soma += Number(numeros[i]) * (pesoInicial - i);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

export function cpfValido(valor: string): boolean {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11 || !/^\d{11}$/.test(valor.replace(/[.\-\s]/g, "")) || /^(\d)\1{10}$/.test(cpf)) return false;
  return digito(cpf.slice(0, 9), 10) === Number(cpf[9]) && digito(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

/** 52998224725 → 529.982.247-25 */
export function formatarCpf(valor: string): string {
  const c = limparCpf(valor);
  return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : valor;
}
