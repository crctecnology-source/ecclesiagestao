import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { cpfValido } from "@/lib/cpf";
import { comoUsuario, consultar, criarBancoComMigrations, simularComo, umaLinha } from "../db/banco-de-teste";
import { convidarEAceitar, montarCenario, type Cenario } from "../db/cenario";

/**
 * Módulo de membros (migration 8): dados básicos x dados pessoais por nível,
 * isolamento, histórico de situação, familiares, funções e auditoria mínima.
 *
 * Níveis no módulo "membros" (matriz padrão): admin da igreja 3 (I1: S1 e F1),
 * secretaria 2 (S1, criada aqui), responsável 2 (F1), consulta 1 (S2),
 * financeiro 0 (S1).
 */
let db: PGlite;
let c: Cenario;
let secretaria: string;
let membroS1: string;
let membroF1: string;
let membroS2: string;
let funcaoDiacono: string;

const CPF_1 = "52998224725";
const CPF_2 = "11144477735";

async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await simularComo(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

const salvar = (usuario: string, membroId: string | null, basico: object, pessoal: object = {}) =>
  umaLinha<{ id: string }>(db, usuario, "select public.salvar_membro($1, $2, $3, $4) as id", [
    c.A.organizacaoId,
    membroId,
    JSON.stringify(basico),
    JSON.stringify(pessoal),
  ]).then((l) => l.id);

const ids = async (usuario: string, sql: string) => (await consultar<{ id: string }>(db, usuario, sql)).map((l) => l.id).sort();

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  secretaria = await convidarEAceitar(db, c.A.admin, c.A.organizacaoId, "secretaria@exemplo.test", "secretaria", [], [c.A.S1]);

  membroS1 = await salvar(secretaria, null, { unidade_id: c.A.S1, nome: "Maria Exemplo", membro_desde: "2020-03-01" }, { cpf: CPF_1, telefone: "11999990000" });
  membroF1 = await salvar(c.A.responsavel, null, { unidade_id: c.A.F1, nome: "João Exemplo" }, { data_nascimento: "1990-05-10" });
  membroS2 = await salvar(c.A.admin, null, { unidade_id: c.A.S2, nome: "Ana Exemplo" }, { email: "ana@exemplo.test" });
  funcaoDiacono = (
    await umaLinha<{ id: string }>(db, c.A.adminIgreja, "insert into public.funcoes_ministeriais (organizacao_id, nome) values ($1, 'Diácono') returning id", [
      c.A.organizacaoId,
    ])
  ).id;
});

describe("CPF", () => {
  it("aplicação e banco usam a mesma regra", async () => {
    const casos = [CPF_1, CPF_2, "52998224724", "11111111111", "123", "", "5299822472a"];
    for (let i = 0; i < 30; i++) casos.push(String(Math.floor(Math.random() * 1e11)).padStart(11, "0"));
    for (const cpf of casos) {
      const { rows } = await db.query<{ ok: boolean }>("select eclesia.cpf_valido($1) as ok", [cpf]);
      expect(rows[0].ok, cpf).toBe(cpfValido(cpf));
    }
  });

  it("recusa CPF inválido e CPF repetido na organização", async () => {
    expect(await erroAo(c.A.admin, "select public.salvar_membro($1, null, $2, $3)", [c.A.organizacaoId, JSON.stringify({ unidade_id: c.A.S1, nome: "Teste CPF" }), JSON.stringify({ cpf: "52998224724" })])).toMatch(/check constraint/);
    expect(await erroAo(c.A.admin, "select public.salvar_membro($1, null, $2, $3)", [c.A.organizacaoId, JSON.stringify({ unidade_id: c.A.S2, nome: "Teste CPF" }), JSON.stringify({ cpf: CPF_1 })])).toMatch(/duplicate key/);
  });

  it("e, na falha, nada fica gravado (membro e dados pessoais na mesma transação)", async () => {
    const { rows } = await db.query("select 1 from public.membros where nome = 'Teste CPF'");
    expect(rows).toEqual([]);
  });
});

describe("quem vê o quê", () => {
  it("dados básicos: cada perfil vê só as unidades em que tem ao menos consulta", async () => {
    const sql = "select id from public.membros";
    expect(await ids(c.A.admin, sql)).toEqual([membroS1, membroF1, membroS2].sort());
    expect(await ids(c.A.adminIgreja, sql)).toEqual([membroS1, membroF1].sort());
    expect(await ids(secretaria, sql)).toEqual([membroS1]);
    expect(await ids(c.A.responsavel, sql)).toEqual([membroF1]);
    expect(await ids(c.A.consulta, sql)).toEqual([membroS2]);
  });

  it("financeiro (sem o módulo), outra organização, a plataforma e quem não tem vínculo não veem ninguém", async () => {
    const sql = "select id from public.membros";
    expect(await ids(c.A.financeiro, sql)).toEqual([]);
    expect(await ids(c.B.admin, sql)).toEqual([]);
    expect(await ids(c.plataforma, sql)).toEqual([]);
    expect(await ids(c.semVinculo, sql)).toEqual([]);
  });

  it("consulta vê o membro, mas não os dados pessoais, a família nem o histórico", async () => {
    await salvar(c.A.admin, membroS2, { unidade_id: c.A.S2, nome: "Ana Exemplo" }, { email: "ana@exemplo.test" });
    await umaLinha(db, c.A.admin, "insert into public.membros_familiares (organizacao_id, membro_id, parentesco, nome) values ($1, $2, 'filho', 'Pedro') returning id", [
      c.A.organizacaoId,
      membroS2,
    ]);
    await umaLinha(db, c.A.admin, "select public.alterar_situacao_membro($1, 'inativo', 'Mudou de cidade') as ok", [membroS2]);
    await umaLinha(db, c.A.admin, "select public.alterar_situacao_membro($1, 'ativo', null) as ok", [membroS2]);

    expect(await consultar(db, c.A.consulta, "select membro_id from public.membros_dados_pessoais")).toEqual([]);
    expect(await consultar(db, c.A.consulta, "select id from public.membros_familiares")).toEqual([]);
    expect(await consultar(db, c.A.consulta, "select id from public.membros_situacoes")).toEqual([]);
    expect((await consultar(db, c.A.admin, "select id from public.membros_situacoes where membro_id = $1", [membroS2])).length).toBe(2);
  });

  it("secretaria e responsável veem os dados pessoais das suas unidades", async () => {
    const cpfs = (await consultar<{ cpf: string | null }>(db, secretaria, "select cpf from public.membros_dados_pessoais")).map((l) => l.cpf);
    expect(cpfs).toEqual([CPF_1]);
    expect((await consultar(db, c.A.responsavel, "select membro_id from public.membros_dados_pessoais")).length).toBe(1);
  });
});

describe("quem cadastra e altera", () => {
  it("consulta não cadastra; secretaria não cadastra em unidade sem acesso", async () => {
    expect(await erroAo(c.A.consulta, "select public.salvar_membro($1, null, $2, '{}')", [c.A.organizacaoId, JSON.stringify({ unidade_id: c.A.S2, nome: "Não pode" })])).toMatch(/row-level security/);
    expect(await erroAo(secretaria, "select public.salvar_membro($1, null, $2, '{}')", [c.A.organizacaoId, JSON.stringify({ unidade_id: c.A.F1, nome: "Não pode" })])).toMatch(/row-level security/);
    expect(await erroAo(c.B.admin, "select public.salvar_membro($1, null, $2, '{}')", [c.A.organizacaoId, JSON.stringify({ unidade_id: c.A.S1, nome: "Invasão" })])).toMatch(/row-level security/);
  });

  it("consulta não altera membro que vê", async () => {
    expect(await erroAo(c.A.consulta, "select public.salvar_membro($1, $2, $3, '{}')", [c.A.organizacaoId, membroS2, JSON.stringify({ unidade_id: c.A.S2, nome: "Alterado" })])).toMatch(/sem permissão/);
  });

  it("muda de unidade só dentro da mesma igreja e para unidade em que também edita", async () => {
    expect(await erroAo(c.A.admin, "update public.membros set unidade_id = $1 where id = $2", [c.A.S2, membroS1])).toMatch(/transferência/);
    expect(await erroAo(secretaria, "update public.membros set unidade_id = $1 where id = $2", [c.A.F1, membroS1])).toMatch(/row-level security/);
    expect(await erroAo(c.A.adminIgreja, "update public.membros set unidade_id = $1 where id = $2", [c.A.F1, membroS1])).toBeNull();
  });

  it("situação só muda pela função, e inativar exige motivo", async () => {
    expect(await erroAo(c.A.admin, "update public.membros set situacao = 'inativo' where id = $1", [membroS1])).toMatch(/permission denied/);
    expect(await erroAo(secretaria, "select public.alterar_situacao_membro($1, 'inativo', '')", [membroS1])).toMatch(/motivo/);
    expect(await erroAo(c.A.consulta, "select public.alterar_situacao_membro($1, 'inativo', 'Motivo qualquer')", [membroS2])).toMatch(/sem permissão/);
    expect(await erroAo(secretaria, "select public.alterar_situacao_membro($1, 'inativo', 'Pediu desligamento')", [membroS1])).toBeNull();
  });

  it("histórico de situação não é alterado nem excluído", async () => {
    expect(await erroAo(c.A.admin, "update public.membros_situacoes set motivo = 'Outro motivo' where membro_id = $1", [membroS2])).toMatch(/permission denied/);
    expect(await erroAo(c.A.admin, "insert into public.membros_situacoes (organizacao_id, membro_id, situacao_anterior, situacao_nova, motivo) values ($1, $2, 'ativo', 'inativo', 'Forjado')", [c.A.organizacaoId, membroS2])).toMatch(/permission denied/);
    const erro = await db.query("delete from public.membros where id = $1", [membroS2]).then(() => null).catch((e: Error) => e.message);
    expect(erro).toMatch(/não podem ser excluídos/);
  });

  it("datas no futuro são recusadas", async () => {
    expect(await erroAo(c.A.admin, "select public.salvar_membro($1, $2, $3, $4)", [c.A.organizacaoId, membroS2, JSON.stringify({ unidade_id: c.A.S2, nome: "Ana Exemplo" }), JSON.stringify({ data_nascimento: "2999-01-01" })])).toMatch(/futuro/);
  });
});

describe("familiares e funções", () => {
  it("familiar removido não volta a ser alterado", async () => {
    await simularComo(db, c.A.responsavel, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "insert into public.membros_familiares (organizacao_id, membro_id, parentesco, nome) values ($1, $2, 'conjuge', 'Clara') returning id",
        [c.A.organizacaoId, membroF1],
      );
      await tx.query("update public.membros_familiares set situacao = 'removido' where id = $1", [rows[0].id]);
      await expect(tx.query("update public.membros_familiares set nome = 'Outra' where id = $1", [rows[0].id])).rejects.toThrow(/removido/);
    });
  });

  it("funções: catálogo só com administração; atribuição com edição; uma em exercício por vez", async () => {
    expect(await erroAo(secretaria, "insert into public.funcoes_ministeriais (organizacao_id, nome) values ($1, 'Presbítero')", [c.A.organizacaoId])).toMatch(/row-level security/);
    const atribuir = "insert into public.membro_funcoes (organizacao_id, membro_id, funcao_id, data_inicio) values ($1, $2, $3, '2024-01-01')";
    expect(await erroAo(c.A.consulta, atribuir, [c.A.organizacaoId, membroS2, funcaoDiacono])).toMatch(/row-level security/);
    await simularComo(db, c.A.responsavel, async (tx) => {
      await tx.query(atribuir, [c.A.organizacaoId, membroF1, funcaoDiacono]);
      await expect(tx.query(atribuir, [c.A.organizacaoId, membroF1, funcaoDiacono])).rejects.toThrow(/duplicate key/);
    });
  });

  it("consulta vê as funções do membro que vê", async () => {
    await umaLinha(db, c.A.admin, "insert into public.membro_funcoes (organizacao_id, membro_id, funcao_id) values ($1, $2, $3) returning id", [
      c.A.organizacaoId,
      membroS2,
      funcaoDiacono,
    ]);
    expect((await consultar(db, c.A.consulta, "select id from public.membro_funcoes")).length).toBe(1);
  });

  it("membro inativo não recebe nova função", async () => {
    await simularComo(db, c.A.admin, async (tx) => {
      await tx.query("select public.alterar_situacao_membro($1, 'inativo', 'Pediu desligamento')", [membroS1]);
      await expect(
        tx.query("insert into public.membro_funcoes (organizacao_id, membro_id, funcao_id) values ($1, $2, $3)", [c.A.organizacaoId, membroS1, funcaoDiacono]),
      ).rejects.toThrow(/ativos/);
    });
  });
});

describe("auditoria mínima", () => {
  it("registra quais campos mudaram, sem os valores pessoais", async () => {
    const { rows } = await db.query<{ tabela: string; dados_anteriores: unknown; dados_novos: Record<string, unknown> }>(
      "select tabela, dados_anteriores, dados_novos from public.auditoria where tabela in ('membros', 'membros_dados_pessoais', 'membros_situacoes', 'membros_familiares')",
    );
    expect(rows.length).toBeGreaterThan(0);
    const texto = JSON.stringify(rows);
    for (const valorPessoal of [CPF_1, "11999990000", "Maria Exemplo", "ana@exemplo.test", "Mudou de cidade", "Pedro", "1990-05-10"]) {
      expect(texto).not.toContain(valorPessoal);
    }
    expect(rows.every((r) => r.dados_anteriores === null && r.dados_novos.valores_registrados === false)).toBe(true);
    const cpf = rows.find((r) => r.tabela === "membros_dados_pessoais" && (r.dados_novos.campos_alterados as string[]).includes("cpf"));
    expect(cpf).toBeTruthy();
  });

  it("anon não executa as funções de membros", async () => {
    const erro = await comoUsuario(db, null, (tx) => tx.query("select public.alterar_situacao_membro($1, 'inativo', 'Motivo qualquer')", [membroS2]))
      .then(() => null)
      .catch((e: Error) => e.message);
    expect(erro).toMatch(/permission denied/);
  });
});
