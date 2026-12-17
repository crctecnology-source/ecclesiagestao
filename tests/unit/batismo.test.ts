import { describe, expect, it } from "vitest";
import { CAMPOS_INSCRICAO, idadeEm, inscricaoPublicaSchema, lerRegistro, registroSchema, celebracaoSchema } from "@/features/batismo/schemas";
import { FINALIDADES } from "@/features/secretaria/links";
import { textoDoConsentimentoBatismo } from "@/lib/consentimento";

const HOJE = "2026-12-16";
const vazio = Object.fromEntries(CAMPOS_INSCRICAO.map((c) => [c, ""])) as Record<(typeof CAMPOS_INSCRICAO)[number], string>;
const base = { ...vazio, nome: "Ana Teste", dataNascimento: "1990-05-10", telefone: "(11) 99999-0000", relacaoComIgreja: "frequenta", aceite: "sim" };
const campos = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) => (r.error?.issues ?? []).map((i) => String(i.path[0])).sort();

describe("inscrição pública de batismo", () => {
  it("adulto com telefone e aceite passa; o schema tem todos os campos do formulário", () => {
    expect(inscricaoPublicaSchema(HOJE).safeParse(base).success).toBe(true);
    expect(Object.keys(inscricaoPublicaSchema(HOJE).safeParse(base).data ?? {}).sort()).toEqual([...CAMPOS_INSCRICAO].sort());
  });

  it("exige nascimento, um contato, a relação com a igreja e o aceite", () => {
    const r = inscricaoPublicaSchema(HOJE).safeParse({ ...base, dataNascimento: "", relacaoComIgreja: "", aceite: "" });
    expect(campos(r)).toEqual(["aceite", "dataNascimento", "relacaoComIgreja"]);
    // A regra "telefone ou e-mail" vale para os dois campos juntos e aparece no telefone.
    expect(campos(inscricaoPublicaSchema(HOJE).safeParse({ ...base, telefone: "" }))).toEqual(["telefone"]);
    expect(inscricaoPublicaSchema(HOJE).safeParse({ ...base, telefone: "", email: "ana@exemplo.test" }).success).toBe(true);
  });

  it("nascimento no futuro é recusado", () => {
    expect(campos(inscricaoPublicaSchema(HOJE).safeParse({ ...base, dataNascimento: "2026-12-17" }))).toEqual(["dataNascimento"]);
  });

  it("menor de 18 anos exige nome e telefone do responsável", () => {
    const menor = { ...base, dataNascimento: "2010-01-01" };
    expect(campos(inscricaoPublicaSchema(HOJE).safeParse(menor))).toEqual(["responsavelNome", "responsavelTelefone"]);
    expect(inscricaoPublicaSchema(HOJE).safeParse({ ...menor, responsavelNome: "Mãe Teste", responsavelTelefone: "11988887777" }).success).toBe(true);
  });

  it("idade conta o aniversário: faz 18 no dia", () => {
    expect(idadeEm("2008-12-16", HOJE)).toBe(18);
    expect(idadeEm("2008-12-17", HOJE)).toBe(17);
    expect(inscricaoPublicaSchema(HOJE).safeParse({ ...base, dataNascimento: "2008-12-16" }).success).toBe(true);
  });

  it("o aceite cita a organização e o responsável legal", () => {
    const texto = textoDoConsentimentoBatismo("Igreja Exemplo");
    expect(texto).toContain("Igreja Exemplo");
    expect(texto).toContain("responsável legal");
  });
});

describe("condução", () => {
  it("registro: ligar, criar ou não alterar o cadastro de membros", () => {
    const id = "8c6cf301-75a8-4898-81cc-fa8a5ff9d250";
    expect(lerRegistro(`membro:${id}`)).toEqual({ membroId: id, unidadeId: null });
    expect(lerRegistro(`unidade:${id}`)).toEqual({ membroId: null, unidadeId: id });
    expect(lerRegistro("nenhum")).toEqual({ membroId: null, unidadeId: null });
    expect(registroSchema.safeParse({ cadastro: "" }).success).toBe(false);
    expect(registroSchema.safeParse({ cadastro: "membro:x" }).success).toBe(false);
  });

  it("celebração: data obrigatória, horário opcional e válido", () => {
    const c = { unidadeId: "8c6cf301-75a8-4898-81cc-fa8a5ff9d250", data: "2027-01-10", horario: "", local: "", observacoes: "" };
    expect(celebracaoSchema.parse(c).horario).toBeNull();
    expect(celebracaoSchema.parse({ ...c, horario: "19:30" }).horario).toBe("19:30");
    expect(celebracaoSchema.safeParse({ ...c, horario: "25:00" }).success).toBe(false);
    expect(celebracaoSchema.safeParse({ ...c, data: "" }).success).toBe(false);
  });

  it("cada finalidade de link usa o módulo certo (mesma regra do banco)", () => {
    expect(FINALIDADES.cadastro.modulo).toBe("secretaria");
    expect(FINALIDADES.batismo.modulo).toBe("batismo");
  });
});
