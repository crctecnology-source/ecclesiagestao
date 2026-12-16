import { describe, expect, it } from "vitest";
import { centavosParaCampo, centavosParaDecimal, decimalParaCentavos, formatarCentavos, textoParaCentavos } from "@/lib/dinheiro";
import { contaSchema, fechamentoSchema, lancamentoSchema } from "@/features/financeiro/schemas";

describe("dinheiro em centavos", () => {
  it.each([
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1234,5", 123450],
    ["1234.56", 123456],
    ["10", 1000],
    ["R$ 10,00", 1000],
    ["0,01", 1],
    ["1.000", 100000],
    ["1.000.000,00", 100000000],
    ["-5,50", -550],
  ])("lê %s", (texto, esperado) => {
    expect(textoParaCentavos(texto)).toBe(esperado);
  });

  it.each(["", "abc", "1,234", "12.34.56", "1,2,3", "10,", "1.23,45", "999999999999999,00"])("recusa %s", (texto) => {
    expect(textoParaCentavos(texto)).toBeNull();
  });

  it("converte do e para o formato do banco sem ponto flutuante", () => {
    expect(decimalParaCentavos("0.10")).toBe(10);
    expect(decimalParaCentavos("0.1")).toBe(10);
    expect(decimalParaCentavos("-89.90")).toBe(-8990);
    expect(decimalParaCentavos("999999999999.99")).toBe(99999999999999);
    expect(decimalParaCentavos(null)).toBe(0);
    expect(centavosParaDecimal(123456)).toBe("1234.56");
    expect(centavosParaDecimal(-5)).toBe("-0.05");
    expect(() => decimalParaCentavos("1e3")).toThrow();
  });

  it("formata para exibir e para o campo", () => {
    expect(formatarCentavos(123456789)).toBe("R$ 1.234.567,89");
    expect(formatarCentavos(-8990)).toBe("-R$ 89,90");
    expect(formatarCentavos(0)).toBe("R$ 0,00");
    expect(centavosParaCampo(1050)).toBe("10,50");
  });
});

describe("validação dos formulários do financeiro", () => {
  const base = {
    unidadeId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d250",
    tipo: "receita",
    categoriaId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d251",
    contaId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d252",
    data: "2026-02-28",
    valor: "1.234,56",
    descricao: "Dízimos",
    formaPagamento: "",
    documento: "",
    observacao: "",
  };

  it("lançamento válido vira centavos e campos vazios viram null", () => {
    const r = lancamentoSchema.parse(base);
    expect(r.valor).toBe(123456);
    expect(r.formaPagamento).toBeNull();
  });

  it.each([
    [{ valor: "0" }, "valor"],
    [{ valor: "-10" }, "valor"],
    [{ valor: "dez" }, "valor"],
    [{ data: "2026-02-30" }, "data"],
    [{ data: "1999-12-31" }, "data"],
    [{ tipo: "transferencia" }, "tipo"],
    [{ formaPagamento: "bitcoin" }, "formaPagamento"],
    [{ unidadeId: "x" }, "unidadeId"],
  ])("recusa %o", (mudanca, campo) => {
    const r = lancamentoSchema.safeParse({ ...base, ...mudanca });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === campo)).toBe(true);
  });

  it("conta aceita saldo inicial negativo; fechamento exige mês válido", () => {
    const conta = contaSchema.parse({
      pessoaJuridicaId: base.unidadeId,
      nome: "Caixa",
      tipo: "caixa",
      banco: "",
      agencia: "",
      numeroConta: "",
      saldoInicial: "-50,00",
      dataSaldoInicial: "2026-01-01",
      situacao: "ativa",
    });
    expect(conta.saldoInicial).toBe(-5000);
    expect(fechamentoSchema.safeParse({ pessoaJuridicaId: base.unidadeId, competencia: "2026-13" }).success).toBe(false);
    expect(fechamentoSchema.safeParse({ pessoaJuridicaId: base.unidadeId, competencia: "2026-01" }).success).toBe(true);
  });
});
