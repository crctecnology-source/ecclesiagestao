import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { cnpjValido, digitosVerificadores, formatarCnpj, limparCnpj } from "@/lib/cnpj";
import { criarBancoComMigrations } from "../db/banco-de-teste";

describe("CNPJ na aplicação", () => {
  it("valida CNPJ numérico", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
  });

  it("valida CNPJ alfanumérico (exemplo da Receita Federal)", () => {
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true);
    expect(cnpjValido("12abc34501de35")).toBe(true);
    expect(cnpjValido("12ABC34501DE36")).toBe(false);
  });

  it("recusa sequências repetidas e tamanhos errados", () => {
    expect(cnpjValido("00000000000000")).toBe(false);
    expect(cnpjValido("1122233300018")).toBe(false);
    expect(cnpjValido("")).toBe(false);
  });

  it("limpa e formata", () => {
    expect(limparCnpj("12.abc.345/01de-35")).toBe("12ABC34501DE35");
    expect(formatarCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
    expect(digitosVerificadores("112223330001")).toBe("81");
  });
});

describe("CNPJ: aplicação e banco usam a mesma regra", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await criarBancoComMigrations();
  });

  it("concordam em casos válidos e inválidos", async () => {
    const casos = ["11222333000181", "11222333000180", "12ABC34501DE35", "12ABC34501DE36", "00000000000000", "ABCDEFGHIJKL00", "1122233300018"];
    for (let i = 0; i < 40; i++) {
      const base = Array.from({ length: 12 }, () => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 36)]).join("");
      casos.push(base + digitosVerificadores(base));
    }
    for (const cnpj of casos) {
      const { rows } = await db.query<{ ok: boolean }>("select eclesia.cnpj_valido($1) as ok", [cnpj]);
      expect(rows[0].ok, cnpj).toBe(cnpjValido(cnpj));
    }
  });
});
