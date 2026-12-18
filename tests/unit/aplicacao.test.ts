import { describe, expect, it } from "vitest";
import { MENU_PAINEL, menuVisivel } from "@/config/navegacao";
import { cadastroSchema, novaSenhaSchema } from "@/features/autenticacao/schemas";
import { cnpjSchema, unidadeSchema } from "@/features/organizacao/schemas";
import { conviteSchema, permissaoIndividualSchema } from "@/features/usuarios/schemas";
import { mensagemDoErro } from "@/lib/erros-banco";
import { DESTINO_PADRAO, destinoSeguro, rotaPrivada, rotaSoVisitante } from "@/lib/rotas";

describe("rotas", () => {
  it("protege as áreas privadas", () => {
    for (const p of ["/painel", "/painel/unidades", "/plataforma", "/convite/x", "/redefinir-senha"]) expect(rotaPrivada(p)).toBe(true);
    for (const p of ["/", "/entrar", "/painelx"]) expect(rotaPrivada(p)).toBe(false);
    expect(rotaSoVisitante("/entrar")).toBe(true);
  });

  it("destino após login só aceita caminhos internos", () => {
    expect(destinoSeguro("/painel/unidades?x=1")).toBe("/painel/unidades?x=1");
    for (const ruim of ["https://malicioso.test", "//malicioso.test", "/\\malicioso.test", "/entrar", "", null]) {
      expect(destinoSeguro(ruim)).toBe(DESTINO_PADRAO);
    }
  });
});

describe("menu", () => {
  it("mostra só o que o nível permite", () => {
    const consulta = menuVisivel({ organizacional: 1 }, false).map((i) => i.href);
    expect(consulta).toContain("/painel/unidades");
    expect(consulta).not.toContain("/painel/usuarios");
    expect(consulta).not.toContain("/painel/auditoria");
    expect(consulta).not.toContain("/painel/financeiro");
    expect(menuVisivel({ organizacional: 1, financeiro: 1 }, false).map((i) => i.href)).toContain("/painel/financeiro");

    const adminIgreja = menuVisivel({ organizacional: 2, usuarios: 3, auditoria: 1 }, false).map((i) => i.href);
    expect(adminIgreja).toContain("/painel/usuarios");
    expect(adminIgreja).not.toContain("/painel/auditoria");

    expect(menuVisivel({ organizacional: 3, usuarios: 3, auditoria: 3, financeiro: 3, membros: 3, secretaria: 3, batismo: 3, documentos: 3, transferencias: 3, notificacoes: 3, relatorios: 3 }, true)).toHaveLength(MENU_PAINEL.length);
  });
});

describe("validação de formulários", () => {
  it("senha forte e confirmação", () => {
    expect(novaSenhaSchema.safeParse({ senha: "abc12345", confirmarSenha: "abc12345" }).success).toBe(true);
    expect(novaSenhaSchema.safeParse({ senha: "abcdefgh", confirmarSenha: "abcdefgh" }).success).toBe(false);
    expect(cadastroSchema.safeParse({ nome: "Ana", email: "a@b.co", senha: "abc12345", confirmarSenha: "x" }).success).toBe(false);
  });

  it("CNPJ é limpo e validado", () => {
    const r = cnpjSchema.safeParse({
      cnpj: "12.abc.345/01de-35",
      razaoSocial: "Igreja Exemplo",
      nomeFantasia: "",
      cep: "01310-100",
      logradouro: "",
      numero: "",
      complemento: "",
      bairro: "",
      cidade: "",
      uf: "sp",
      situacao: "ativa",
    });
    expect(r.success && r.data).toMatchObject({ cnpj: "12ABC34501DE35", cep: "01310100", uf: "SP", nomeFantasia: null });
  });

  it("sede não fica abaixo de outra unidade", () => {
    const base = {
      igrejaId: "8b7a1c1e-3f6d-4a51-9a3e-2f1d4c5b6a70",
      unidadeSuperiorId: "",
      pessoaJuridicaId: "",
      nome: "Sede",
      email: "",
      telefone: "",
      cep: "",
      logradouro: "",
      numero: "",
      complemento: "",
      bairro: "",
      cidade: "",
      uf: "",
      situacao: "ativa",
    };
    expect(unidadeSchema.safeParse({ ...base, tipo: "sede" }).success).toBe(true);
    expect(
      unidadeSchema.safeParse({ ...base, tipo: "sede", unidadeSuperiorId: "2c1b0a9f-8e7d-4c6b-9a5f-4e3d2c1b0a99" }).success,
    ).toBe(false);
  });

  it("convite exige igreja ou unidade, exceto para administrador da organização", () => {
    expect(conviteSchema.safeParse({ email: "a@b.co", papel: "consulta", igrejas: [], unidades: [] }).success).toBe(false);
    expect(conviteSchema.safeParse({ email: "a@b.co", papel: "admin_organizacao", igrejas: [], unidades: [] }).success).toBe(true);
  });

  it("ajuste individual vazio remove o ajuste", () => {
    const r = permissaoIndividualSchema.safeParse({ modulo: "financeiro", unidadeId: "", nivel: "" });
    expect(r.success && r.data).toMatchObject({ nivel: null, unidadeId: null });
  });
});

describe("erros do banco", () => {
  it("não mostram mensagens técnicas", () => {
    expect(mensagemDoErro({ code: "42501", message: "new row violates row-level security policy" }, "t")).toBe(
      "Você não tem permissão para esta operação.",
    );
    expect(mensagemDoErro({ code: "42501", message: "Você só pode convidar para igrejas que administra." }, "t")).toBe(
      "Você só pode convidar para igrejas que administra.",
    );
    expect(mensagemDoErro({ code: "23505", message: "duplicate key value" }, "t")).toBe("Já existe um cadastro com estes dados.");
  });
});
