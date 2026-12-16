import { describe, expect, it } from "vitest";
import { menuVisivel } from "@/config/navegacao";
import { CAMPOS_MEMBRO, familiarSchema, membroSchema, situacaoSchema } from "@/features/membros/schemas";
import { textoDeBusca } from "@/features/membros/consultas";
import { cpfValido, formatarCpf, limparCpf } from "@/lib/cpf";
import { formatarTelefone } from "@/lib/formularios";

const vazio = {
  unidadeId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d250",
  nome: "Maria da Silva",
  membroDesde: "",
  dataNascimento: "",
  sexo: "",
  estadoCivil: "",
  cpf: "",
  email: "",
  telefone: "",
  cep: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  dataBatismo: "",
  igrejaAnterior: "",
  observacoes: "",
};

describe("CPF", () => {
  it("valida, limpa e formata", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("5299822472a")).toBe(false);
    expect(limparCpf("529.982.247-25")).toBe("52998224725");
    expect(formatarCpf("52998224725")).toBe("529.982.247-25");
  });
});

it("formata telefone", () => {
  expect(formatarTelefone("11988887777")).toBe("(11) 98888-7777");
  expect(formatarTelefone("1133334444")).toBe("(11) 3333-4444");
  expect(formatarTelefone("123")).toBe("123");
});

describe("formulário de membro", () => {
  it("só nome e unidade são obrigatórios; vazios viram null", () => {
    const r = membroSchema.parse(vazio);
    expect(r.cpf).toBeNull();
    expect(r.dataNascimento).toBeNull();
    expect(r.sexo).toBeNull();
  });

  it("o schema tem todos os campos do formulário (inclusive endereço)", () => {
    expect(Object.keys(membroSchema.shape).sort()).toEqual([...CAMPOS_MEMBRO].sort());
  });

  it("aceita nascimentos antigos (antes de 2000)", () => {
    const r = membroSchema.parse({ ...vazio, dataNascimento: "1938-04-12", membroDesde: "1975-01-05", dataBatismo: "1960-10-02" });
    expect(r.dataNascimento).toBe("1938-04-12");
    expect(membroSchema.safeParse({ ...vazio, dataNascimento: "1899-12-31" }).success).toBe(false);
  });

  it("limpa o CPF e recusa inválido", () => {
    expect(membroSchema.parse({ ...vazio, cpf: "529.982.247-25" }).cpf).toBe("52998224725");
    const r = membroSchema.safeParse({ ...vazio, cpf: "123.456.789-00" });
    expect(r.error?.issues[0].path).toEqual(["cpf"]);
  });

  it.each([
    [{ nome: "Al" }, "nome"],
    [{ unidadeId: "" }, "unidadeId"],
    [{ email: "x@" }, "email"],
    [{ telefone: "123" }, "telefone"],
    [{ dataNascimento: "2026-02-30" }, "dataNascimento"],
    [{ sexo: "outro" }, "sexo"],
    [{ uf: "XX" }, "uf"],
  ])("recusa %o", (mudanca, campo) => {
    const r = membroSchema.safeParse({ ...vazio, ...mudanca });
    expect(r.error?.issues.some((i) => i.path[0] === campo)).toBe(true);
  });

  it("inativar exige motivo; reativar não", () => {
    expect(situacaoSchema.safeParse({ situacao: "inativo", motivo: "" }).success).toBe(false);
    expect(situacaoSchema.safeParse({ situacao: "inativo", motivo: "Mudou de cidade" }).success).toBe(true);
    expect(situacaoSchema.safeParse({ situacao: "ativo", motivo: "" }).success).toBe(true);
  });

  it("familiar exige parentesco válido", () => {
    expect(familiarSchema.safeParse({ parentesco: "primo", nome: "José", dataNascimento: "" }).success).toBe(false);
    expect(familiarSchema.safeParse({ parentesco: "filho", nome: "José", dataNascimento: "" }).success).toBe(true);
  });

  it("busca pelo nome não leva curingas nem caracteres de filtro", () => {
    expect(textoDeBusca("  ma%ria_(teste),*  ")).toBe("ma ria teste");
    expect(textoDeBusca(["x"])).toBe("");
  });
});

describe("menu", () => {
  it("Membros aparece com consulta no módulo e some sem ele", () => {
    expect(menuVisivel({ organizacional: 1, membros: 1 }, false).map((i) => i.href)).toContain("/painel/membros");
    expect(menuVisivel({ organizacional: 1, financeiro: 2 }, false).map((i) => i.href)).not.toContain("/painel/membros");
  });
});
