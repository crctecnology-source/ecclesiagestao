import { describe, expect, it } from "vitest";
import { CAMPOS_SOLICITACAO, fimDoDia, linkSchema, solicitacaoPublicaSchema } from "@/features/secretaria/schemas";
import { situacaoDoLink, type LinkCadastro } from "@/features/secretaria/consultas";
import { textoDoConsentimento, VERSAO_CONSENTIMENTO } from "@/lib/consentimento";
import { deslocarDias } from "@/lib/datas";
import { rotaPrivada } from "@/lib/rotas";

const vazio = Object.fromEntries(CAMPOS_SOLICITACAO.map((c) => [c, ""])) as Record<(typeof CAMPOS_SOLICITACAO)[number], string>;

describe("formulário público", () => {
  it("exige nome e aceite; o resto é opcional", () => {
    const r = solicitacaoPublicaSchema.safeParse({ ...vazio, nome: "Ana Teste" });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["aceite"]);
    expect(solicitacaoPublicaSchema.safeParse({ ...vazio, nome: "Ana Teste", aceite: "sim" }).success).toBe(true);
  });

  it("o schema tem todos os campos do formulário", () => {
    expect(Object.keys(solicitacaoPublicaSchema.shape).sort()).toEqual([...CAMPOS_SOLICITACAO].sort());
  });

  it("valida CPF, e-mail e datas como o cadastro interno", () => {
    const r = solicitacaoPublicaSchema.safeParse({ ...vazio, nome: "Ana Teste", aceite: "sim", cpf: "111.111.111-11", email: "x@", dataNascimento: "1950-02-30" });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["cpf", "dataNascimento", "email"]);
  });

  it("a página pública não exige login", () => {
    expect(rotaPrivada("/formulario/" + "a".repeat(64))).toBe(false);
  });

  it("o texto do aceite cita a organização e tem versão", () => {
    expect(textoDoConsentimento("Igreja Exemplo")).toContain("Igreja Exemplo");
    expect(VERSAO_CONSENTIMENTO).toMatch(/^\d{4}-\d{2}$/);
  });
});

describe("links", () => {
  it("validade vira o fim do dia em Brasília", () => {
    expect(new Date(fimDoDia("2027-01-31")).toISOString()).toBe("2027-02-01T02:59:59.000Z");
  });

  it("limite de envios opcional, de 1 a 10.000", () => {
    const base = { unidadeId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d250", titulo: "Cadastro", validoAte: "2027-01-31" };
    expect(linkSchema.parse({ ...base, limiteEnvios: "" }).limiteEnvios).toBeNull();
    expect(linkSchema.parse({ ...base, limiteEnvios: "50" }).limiteEnvios).toBe(50);
    expect(linkSchema.safeParse({ ...base, limiteEnvios: "0" }).success).toBe(false);
    expect(linkSchema.safeParse({ ...base, limiteEnvios: "2,5" }).success).toBe(false);
  });

  it("situação: desativado, expirado, esgotado ou aberto", () => {
    const link = { situacao: "ativo", expira_em: "2027-01-01T00:00:00Z", limite_envios: 2, envios: 1 } as LinkCadastro;
    const antes = Date.parse("2026-12-20T00:00:00Z");
    expect(situacaoDoLink(link, antes)).toBe("aberto");
    expect(situacaoDoLink({ ...link, envios: 2 }, antes)).toBe("esgotado");
    expect(situacaoDoLink(link, Date.parse("2027-01-02T00:00:00Z"))).toBe("expirado");
    expect(situacaoDoLink({ ...link, situacao: "desativado" }, antes)).toBe("desativado");
  });

  it("deslocarDias atravessa meses e anos", () => {
    expect(deslocarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(deslocarDias("2026-12-16", 365)).toBe("2027-12-16");
    expect(deslocarDias("2027-03-01", -1)).toBe("2027-02-28");
  });
});
