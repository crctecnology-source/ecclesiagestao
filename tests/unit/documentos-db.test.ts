import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, umaLinha } from "../db/banco-de-teste";
import { montarCenario, type Cenario } from "../db/cenario";

/**
 * Documentos e licenças (migration 11): catálogo de tipos, documentos de
 * unidade ou de CNPJ, versões com vencimento calculado e arquivos privados.
 *
 * Níveis em "documentos": admin da igreja 3 (S1, F1 → CNPJ A), responsável 2 (F1;
 * o CNPJ A é só da S1), financeiro 1 (S1 → CNPJ A), consulta 1 (S2 → CNPJ A2).
 */
let db: PGlite;
let c: Cenario;
let tipoAlvara: string;
let tipoEstatuto: string;
let docF1: string;
let docCnpj: string;

async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await comoUsuario(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

const inserirDocumento = (usuario: string, campos: { unidade?: string | null; cnpj?: string | null; tipo?: string; titulo?: string }) =>
  umaLinha<{ id: string }>(
    db,
    usuario,
    `insert into public.documentos (organizacao_id, tipo_id, titulo, unidade_id, pessoa_juridica_id)
     values ($1, $2, $3, $4, $5) returning id`,
    [c.A.organizacaoId, campos.tipo ?? tipoAlvara, campos.titulo ?? "Alvará do templo", campos.unidade ?? null, campos.cnpj ?? null],
  ).then((l) => l.id);

const registrarVersao = (usuario: string, documento: string, emitidoEm: string, quantidade: number | null, unidade: string | null) =>
  umaLinha<{ id: string; numero: number; vence_em: string | null }>(
    db,
    usuario,
    `insert into public.documento_versoes (organizacao_id, documento_id, emitido_em, validade_quantidade, validade_unidade)
     values ($1, $2, $3, $4, $5) returning id, numero, vence_em::text`,
    [c.A.organizacaoId, documento, emitidoEm, quantidade, unidade],
  );

const documento = async (id: string) =>
  (await db.query<{ versao_atual: number; vence_em: string | null; situacao: string }>(
    "select versao_atual, vence_em::text, situacao from public.documentos where id = $1",
    [id],
  )).rows[0];

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
});

describe("catálogo de tipos", () => {
  it("só a administração de documentos cria; quem usa documentos lê", async () => {
    const sql = "insert into public.tipos_documento (organizacao_id, nome, validade_quantidade, validade_unidade) values ($1, $2, $3, $4) returning id";
    expect(await erroAo(c.A.responsavel, sql, [c.A.organizacaoId, "Alvará", 1, "anos"])).toMatch(/row-level security/);
    expect(await erroAo(c.B.admin, sql, [c.A.organizacaoId, "Alvará", 1, "anos"])).toMatch(/row-level security/);
    tipoAlvara = (await umaLinha<{ id: string }>(db, c.A.adminIgreja, sql, [c.A.organizacaoId, "Alvará de funcionamento", 1, "anos"])).id;
    tipoEstatuto = (await umaLinha<{ id: string }>(db, c.A.admin, sql, [c.A.organizacaoId, "Estatuto social", null, null])).id;
    expect(await erroAo(c.A.admin, sql, [c.A.organizacaoId, " alvará de FUNCIONAMENTO ", 1, "anos"])).toMatch(/duplicate key/);
    expect(await erroAo(c.A.admin, sql, [c.A.organizacaoId, "Certidão", 30, null])).toMatch(/check constraint/);
    for (const quem of [c.A.consulta, c.A.financeiro, c.A.responsavel]) {
      expect((await consultar(db, quem, "select id from public.tipos_documento")).length).toBe(2);
    }
    expect(await consultar(db, c.B.admin, "select id from public.tipos_documento")).toEqual([]);
  });
});

describe("documentos", () => {
  it("pertencem a uma unidade ou a um CNPJ, nunca aos dois", async () => {
    expect(await erroAo(c.A.admin, "insert into public.documentos (organizacao_id, tipo_id, titulo) values ($1, $2, 'Sem dono')", [c.A.organizacaoId, tipoAlvara])).toMatch(
      /check constraint|row-level security/,
    );
    const ambos = await erroAo(
      c.A.admin,
      "insert into public.documentos (organizacao_id, tipo_id, titulo, unidade_id, pessoa_juridica_id) values ($1, $2, 'Os dois', $3, $4)",
      [c.A.organizacaoId, tipoAlvara, c.A.S1, c.A.cnpjA],
    );
    expect(ambos).toMatch(/check constraint/);
  });

  it("edição na unidade cadastra; documento de CNPJ segue as unidades do CNPJ", async () => {
    docF1 = await inserirDocumento(c.A.responsavel, { unidade: c.A.F1 });
    expect(await erroAo(c.A.responsavel, "insert into public.documentos (organizacao_id, tipo_id, titulo, unidade_id) values ($1, $2, 'Alvará', $3)", [c.A.organizacaoId, tipoAlvara, c.A.S1])).toMatch(
      /row-level security/,
    );
    // O CNPJ A é só da S1: o responsável (F1) não tem acesso a ele.
    expect(
      await erroAo(c.A.responsavel, "insert into public.documentos (organizacao_id, tipo_id, titulo, pessoa_juridica_id) values ($1, $2, 'Estatuto', $3)", [
        c.A.organizacaoId,
        tipoEstatuto,
        c.A.cnpjA,
      ]),
    ).toMatch(/row-level security/);
    expect(await erroAo(c.A.financeiro, "insert into public.documentos (organizacao_id, tipo_id, titulo, unidade_id) values ($1, $2, 'Alvará', $3)", [c.A.organizacaoId, tipoAlvara, c.A.S1])).toMatch(
      /row-level security/,
    );
    docCnpj = await inserirDocumento(c.A.adminIgreja, { cnpj: c.A.cnpjA, tipo: tipoEstatuto, titulo: "Estatuto social" });
    await inserirDocumento(c.A.admin, { unidade: c.A.S2, titulo: "Alvará da Sede 2" });
  });

  it("cada um vê só os documentos que alcança", async () => {
    const titulos = async (quem: string) =>
      (await consultar<{ titulo: string }>(db, quem, "select titulo from public.documentos order by titulo")).map((d) => d.titulo);
    expect(await titulos(c.A.adminIgreja)).toEqual(["Alvará do templo", "Estatuto social"]);
    expect(await titulos(c.A.responsavel)).toEqual(["Alvará do templo"]);
    expect(await titulos(c.A.financeiro)).toEqual(["Estatuto social"]);
    expect(await titulos(c.A.consulta)).toEqual(["Alvará da Sede 2"]);
    expect(await titulos(c.A.admin)).toHaveLength(3);
    expect(await titulos(c.B.admin)).toEqual([]);
    expect(await titulos(c.plataforma)).toEqual([]);
  });

  it("unidade, CNPJ e vencimento não são alterados pelo usuário", async () => {
    expect(await erroAo(c.A.responsavel, "update public.documentos set unidade_id = $2 where id = $1", [docF1, c.A.S1])).toMatch(/permission denied/);
    expect(await erroAo(c.A.responsavel, "update public.documentos set vence_em = '2099-01-01' where id = $1", [docF1])).toMatch(/permission denied/);
    expect(await erroAo(c.A.consulta, "update public.documentos set titulo = 'X título' where id = $1", [docF1])).toBeNull();
    expect((await db.query<{ titulo: string }>("select titulo from public.documentos where id = $1", [docF1])).rows[0].titulo).toBe("Alvará do templo");
  });
});

describe("versões e vencimento", () => {
  it("o banco numera e calcula o vencimento (dias, meses, anos ou sem validade)", async () => {
    const v1 = await registrarVersao(c.A.responsavel, docF1, "2026-01-31", 1, "meses");
    expect(v1).toMatchObject({ numero: 1, vence_em: "2026-02-28" });
    expect(await documento(docF1)).toMatchObject({ versao_atual: 1, vence_em: "2026-02-28" });
    const estatuto = await registrarVersao(c.A.adminIgreja, docCnpj, "2020-05-10", null, null);
    expect(estatuto.vence_em).toBeNull();
    expect((await registrarVersao(c.A.adminIgreja, docCnpj, "2024-02-29", 1, "anos")).vence_em).toBe("2025-02-28");
    expect((await registrarVersao(c.A.adminIgreja, docCnpj, "2026-01-01", 180, "dias")).vence_em).toBe("2026-06-30");
  });

  it("renovação: a anterior vira substituída e o documento passa a seguir a nova", async () => {
    const v2 = await registrarVersao(c.A.responsavel, docF1, "2026-02-20", 1, "anos");
    expect(v2).toMatchObject({ numero: 2, vence_em: "2027-02-20" });
    const { rows } = await db.query<{ numero: number; situacao: string }>(
      "select numero, situacao from public.documento_versoes where documento_id = $1 order by numero",
      [docF1],
    );
    expect(rows).toEqual([
      { numero: 1, situacao: "substituida" },
      { numero: 2, situacao: "vigente" },
    ]);
    expect(await documento(docF1)).toMatchObject({ versao_atual: 2, vence_em: "2027-02-20" });
  });

  it("versão registrada não muda; emissão no futuro e número escolhido são recusados", async () => {
    expect(await erroAo(c.A.admin, "update public.documento_versoes set emitido_em = '2026-01-01' where documento_id = $1", [docF1])).toMatch(/permission denied/);
    await expect(db.query("update public.documento_versoes set emitido_em = '2026-01-01' where documento_id = $1", [docF1])).rejects.toThrow(/não muda/);
    expect(
      await erroAo(c.A.responsavel, "insert into public.documento_versoes (organizacao_id, documento_id, emitido_em) values ($1, $2, current_date + 2)", [c.A.organizacaoId, docF1]),
    ).toMatch(/futuro/);
    expect(
      await erroAo(c.A.responsavel, "insert into public.documento_versoes (organizacao_id, documento_id, emitido_em, numero) values ($1, $2, '2026-01-01', 9)", [
        c.A.organizacaoId,
        docF1,
      ]),
    ).toMatch(/permission denied/);
    expect(await erroAo(c.A.consulta, "insert into public.documento_versoes (organizacao_id, documento_id, emitido_em) values ($1, $2, '2026-01-01')", [c.A.organizacaoId, docF1])).toMatch(
      /row-level security/,
    );
  });

  it("arquivar exige motivo e bloqueia novas versões; reativar volta a aceitar", async () => {
    expect(await erroAo(c.A.responsavel, "update public.documentos set situacao = 'arquivado' where id = $1", [docF1])).toMatch(/check constraint/);
    await comoUsuario(db, c.A.responsavel, (tx) =>
      tx.query("update public.documentos set situacao = 'arquivado', motivo_arquivamento = 'Imóvel devolvido' where id = $1", [docF1]),
    );
    expect(await erroAo(c.A.responsavel, "insert into public.documento_versoes (organizacao_id, documento_id, emitido_em) values ($1, $2, '2026-03-01')", [c.A.organizacaoId, docF1])).toMatch(
      /arquivado/,
    );
    await comoUsuario(db, c.A.responsavel, (tx) => tx.query("update public.documentos set situacao = 'ativo' where id = $1", [docF1]));
    expect(await documento(docF1)).toMatchObject({ situacao: "ativo" });
    expect((await db.query<{ m: string | null }>("select motivo_arquivamento as m from public.documentos where id = $1", [docF1])).rows[0].m).toBeNull();
  });
});

describe("arquivos", () => {
  let vigente: string;
  let substituida: string;
  const caminho = (versao: string, doc = docF1, org = c.A.organizacaoId) => `${org}/${doc}/${versao}/arquivo.pdf`;
  const registrar = (usuario: string, versao: string, nome = "arquivo.pdf", doc = docF1) =>
    erroAo(
      usuario,
      `insert into public.documento_arquivos (organizacao_id, documento_id, versao_id, caminho, nome_arquivo, tipo_mime, tamanho)
       values ($1, $2, $3, $4, $5, 'application/pdf', 1000)`,
      [c.A.organizacaoId, doc, versao, caminho(versao, doc).replace("arquivo.pdf", nome), nome],
    );
  const enviar = (usuario: string, nome: string) => erroAo(usuario, "insert into storage.objects (bucket_id, name) values ('documentos', $1)", [nome]);

  beforeAll(async () => {
    const { rows } = await db.query<{ id: string; situacao: string }>("select id, situacao from public.documento_versoes where documento_id = $1", [docF1]);
    vigente = rows.find((v) => v.situacao === "vigente")!.id;
    substituida = rows.find((v) => v.situacao === "substituida")!.id;
  });

  it("bucket privado, até 10 MB, só PDF, JPG e PNG", async () => {
    const { rows } = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'documentos'",
    );
    expect(rows[0]).toEqual({ public: false, file_size_limit: 10485760, allowed_mime_types: ["application/pdf", "image/jpeg", "image/png"] });
  });

  it("só a versão vigente recebe arquivos; tamanho e tipo conferidos", async () => {
    expect(await registrar(c.A.responsavel, vigente)).toBeNull();
    expect(await registrar(c.A.responsavel, substituida)).toMatch(/versão vigente/);
    expect(await registrar(c.A.consulta, vigente, "outro.pdf")).toMatch(/row-level security/);
    const grande = await erroAo(
      c.A.responsavel,
      `insert into public.documento_arquivos (organizacao_id, documento_id, versao_id, caminho, nome_arquivo, tipo_mime, tamanho)
       values ($1, $2, $3, $4, 'grande.pdf', 'application/pdf', 10485761)`,
      [c.A.organizacaoId, docF1, vigente, caminho(vigente).replace("arquivo.pdf", "grande.pdf")],
    );
    expect(grande).toMatch(/check constraint/);
  });

  it("o Storage só aceita arquivo já registrado, de quem edita o documento", async () => {
    expect(await enviar(c.A.responsavel, caminho(vigente))).toBeNull();
    expect(await enviar(c.A.responsavel, caminho(vigente).replace("arquivo.pdf", "nao-registrado.pdf"))).toMatch(/row-level security/);
    expect(await enviar(c.A.responsavel, caminho(vigente, docF1, c.B.organizacaoId))).toMatch(/row-level security/);
    expect(await enviar(c.A.adminIgreja, `${c.A.organizacaoId}/${docF1}/arquivo.pdf`)).toMatch(/row-level security/);
  });

  it("leitura do arquivo segue o documento", async () => {
    const ve = async (quem: string) => (await consultar(db, quem, "select name from storage.objects where bucket_id = 'documentos'")).length;
    expect(await ve(c.A.responsavel)).toBe(1);
    expect(await ve(c.A.adminIgreja)).toBe(1);
    expect(await ve(c.A.financeiro)).toBe(0);
    expect(await ve(c.A.consulta)).toBe(0);
    expect(await ve(c.B.admin)).toBe(0);
  });

  it("o arquivo nasce pendente e só fica ativo se o objeto chegou com o mesmo tamanho e tipo", async () => {
    const ativar = () => erroAo(c.A.responsavel, "update public.documento_arquivos set situacao = 'ativo' where caminho = $1", [caminho(vigente)]);
    const situacao = async () =>
      (await db.query<{ situacao: string }>("select situacao from public.documento_arquivos where caminho = $1", [caminho(vigente)])).rows[0].situacao;
    expect(await situacao()).toBe("pendente");
    // O objeto existe, mas sem metadados que confiram (tamanho diferente).
    await db.query("update storage.objects set metadata = '{\"size\": 999, \"mimetype\": \"application/pdf\"}' where name = $1", [caminho(vigente)]);
    expect(await ativar()).toMatch(/não confere/);
    await db.query("update storage.objects set metadata = '{\"size\": 1000, \"mimetype\": \"image/png\"}' where name = $1", [caminho(vigente)]);
    expect(await ativar()).toMatch(/não confere/);
    await db.query("update storage.objects set metadata = '{\"size\": 1000, \"mimetype\": \"application/pdf\"}' where name = $1", [caminho(vigente)]);
    expect(await ativar()).toBeNull();
    expect(await situacao()).toBe("ativo");
    // Ativo não volta a pendente nem recebe novo envio pelo mesmo caminho.
    expect(await erroAo(c.A.responsavel, "update public.documento_arquivos set situacao = 'pendente' where caminho = $1", [caminho(vigente)])).toMatch(/ativado/);
    expect(await enviar(c.A.responsavel, caminho(vigente))).toMatch(/row-level security|duplicate key/);
  });

  it("arquivo pendente sem objeto não é ativado", async () => {
    expect(await registrar(c.A.responsavel, vigente, "sem-envio.pdf")).toBeNull();
    expect(
      await erroAo(c.A.responsavel, "update public.documento_arquivos set situacao = 'ativo' where caminho like '%sem-envio.pdf'"),
    ).toMatch(/não chegou/);
  });

  it("arquivo só é marcado como removido; nunca apagado", async () => {
    expect(await erroAo(c.A.responsavel, "update public.documento_arquivos set nome_arquivo = 'x.pdf' where versao_id = $1", [vigente])).toMatch(/permission denied/);
    expect(await erroAo(c.A.responsavel, "update public.documento_arquivos set situacao = 'removido' where versao_id = $1", [vigente])).toBeNull();
    expect(await erroAo(c.A.responsavel, "update public.documento_arquivos set situacao = 'ativo' where versao_id = $1", [vigente])).toMatch(/removido/);
    expect(await erroAo(c.A.responsavel, "delete from public.documento_arquivos where versao_id = $1", [vigente])).toMatch(/permission denied/);
    // Removido do documento, o arquivo não pode ser reenviado pelo mesmo caminho.
    expect(await enviar(c.A.responsavel, caminho(vigente).replace("arquivo.pdf", "outro.pdf"))).toMatch(/row-level security/);
  });

  it("a auditoria registra documentos e versões", async () => {
    const { rows } = await db.query<{ tabela: string }>(
      "select distinct tabela from public.auditoria where tabela like 'documento%' or tabela = 'tipos_documento' order by 1",
    );
    expect(rows.map((r) => r.tabela)).toEqual(["documento_arquivos", "documento_versoes", "documentos", "tipos_documento"]);
  });
});
