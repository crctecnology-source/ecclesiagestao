import { describe, expect, it } from "vitest";
import {
  conferirArquivos,
  documentoSchema,
  situacaoDoVencimento,
  textoValidade,
  tipoSchema,
  versaoSchema,
} from "@/features/documentos/schemas";

const ID = "3f1c2a7e-5b8d-4c9e-a1f2-0123456789ab";

describe("tipos de documento", () => {
  it("validade: vazia = sem validade; com unidade exige número de 1 a 3650", () => {
    expect(tipoSchema.parse({ nome: "Estatuto", validadeQuantidade: "5", validadeUnidade: "" })).toEqual({
      nome: "Estatuto",
      validade_quantidade: null,
      validade_unidade: null,
    });
    expect(tipoSchema.parse({ nome: "Alvará", validadeQuantidade: "1", validadeUnidade: "anos" })).toMatchObject({ validade_quantidade: 1, validade_unidade: "anos" });
    const r = tipoSchema.safeParse({ nome: "Alvará", validadeQuantidade: "0", validadeUnidade: "anos" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["validadeQuantidade"]);
    expect(tipoSchema.safeParse({ nome: "Alvará", validadeQuantidade: "2", validadeUnidade: "semanas" }).success).toBe(false);
  });
});

describe("documento", () => {
  it("dono vira unidade ou CNPJ", () => {
    const base = { tipoId: ID, titulo: "Alvará do templo", observacoes: "" };
    expect(documentoSchema.parse({ ...base, dono: `unidade:${ID}` }).dono).toEqual({ unidade_id: ID, pessoa_juridica_id: null });
    expect(documentoSchema.parse({ ...base, dono: `cnpj:${ID}` }).dono).toEqual({ unidade_id: null, pessoa_juridica_id: ID });
    expect(documentoSchema.safeParse({ ...base, dono: "igreja:x" }).success).toBe(false);
  });
});

describe("versão", () => {
  it("emissão não pode ser no futuro", () => {
    const s = versaoSchema("2026-12-17");
    const base = { validadeQuantidade: "1", validadeUnidade: "anos", numeroDocumento: "", observacoes: "" };
    expect(s.parse({ ...base, emitidoEm: "2026-12-17" })).toMatchObject({ emitido_em: "2026-12-17", validade_quantidade: 1, numero_documento: null });
    expect(s.safeParse({ ...base, emitidoEm: "2026-12-18" }).success).toBe(false);
    expect(s.safeParse({ ...base, emitidoEm: "2026-02-30" }).success).toBe(false);
  });
});

describe("arquivos", () => {
  const pdf = (name: string, size = 1000) => ({ name, type: "application/pdf", size });
  it("tipo, tamanho, quantidade e total do envio", () => {
    expect(conferirArquivos([], false)).toBeNull();
    expect(conferirArquivos([], true)).toMatch(/pelo menos um/);
    expect(conferirArquivos([pdf("a.pdf")], true)).toBeNull();
    expect(conferirArquivos([{ name: "a.webp", type: "image/webp", size: 10 }], true)).toMatch(/PDF, JPG ou PNG/);
    expect(conferirArquivos([pdf("a.pdf", 10 * 1024 * 1024 + 1)], true)).toMatch(/10 MB/);
    expect(conferirArquivos(Array.from({ length: 6 }, (_, i) => pdf(`${i}.pdf`)), true)).toMatch(/no máximo 5/);
    expect(conferirArquivos([pdf("a.pdf", 9 * 1024 * 1024), pdf("b.pdf", 9 * 1024 * 1024), pdf("c.pdf", 3 * 1024 * 1024)], true)).toMatch(/20 MB/);
  });
});

describe("vencimento", () => {
  it("conta os dias em relação a hoje", () => {
    expect(situacaoDoVencimento(null, "2026-12-17")).toEqual({ tipo: "sem_validade" });
    expect(situacaoDoVencimento("2026-12-17", "2026-12-17")).toEqual({ tipo: "a_vencer", dias: 0 });
    expect(situacaoDoVencimento("2027-02-15", "2026-12-17")).toEqual({ tipo: "a_vencer", dias: 60 });
    expect(situacaoDoVencimento("2026-12-01", "2026-12-17")).toEqual({ tipo: "vencido", dias: 16 });
  });
  it("texto da validade", () => {
    expect(textoValidade(1, "anos")).toBe("1 ano");
    expect(textoValidade(6, "meses")).toBe("6 meses");
    expect(textoValidade(1, "meses")).toBe("1 mês");
    expect(textoValidade(null, null)).toBe("Sem validade");
  });
});
