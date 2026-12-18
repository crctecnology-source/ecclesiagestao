import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, umaLinha } from "../db/banco-de-teste";
import { montarCenario, type Cenario } from "../db/cenario";

/**
 * Relatório de membros (migration 14).
 *
 * Unidade entra no relatório com "relatorios" >= 1 e "membros" >= 1 nela;
 * listas com nomes só onde há edição de membros (2).
 * Admin da igreja: I1 (S1 e F1), membros 3. Responsável: F1, membros 2.
 * Consulta: S2, membros 1. Financeiro: S1, membros 0.
 */
let db: PGlite;
let c: Cenario;
let inicio: string;
let fim: string;
let mes: number;

type Resumo = { unidade: string; ativos: number; inativos: number; transferidos: number; entradas: number; saidas: number; recebidos: number; enviados: number; batizados: number };
const resumo = (usuario: string) =>
  consultar<Resumo>(db, usuario, "select * from public.relatorio_membros_resumo($1, $2, $3)", [c.A.organizacaoId, inicio, fim]);
const lista = (usuario: string, tipo: string) =>
  consultar<{ unidade: string; nome: string; data: string; detalhe: string | null }>(
    db,
    usuario,
    "select * from public.relatorio_membros_lista($1, $2, $3, $4, $5)",
    [c.A.organizacaoId, tipo, inicio, fim, mes],
  );

async function membro(unidade: string, nome: string, desdeDiasAtras: number, nascimento: string | null, batismo: string | null = null) {
  return (
    await umaLinha<{ id: string }>(db, c.A.admin, "select public.salvar_membro($1, null, $2, $3) as id", [
      c.A.organizacaoId,
      JSON.stringify({ unidade_id: unidade, nome, membro_desde: await diasAtras(desdeDiasAtras) }),
      JSON.stringify({ data_nascimento: nascimento, data_batismo: batismo }),
    ])
  ).id;
}
const diasAtras = async (n: number) => (await db.query<{ d: string }>("select (eclesia.hoje() - $1::int)::text as d", [n])).rows[0].d;

async function erroAo(usuario: string | null, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await comoUsuario(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  const r = await db.query<{ inicio: string; fim: string; mes: number; aniversario: string; outro: string }>(
    `select (eclesia.hoje() - 60)::text as inicio, eclesia.hoje()::text as fim, extract(month from eclesia.hoje())::int as mes,
            (eclesia.hoje() - interval '30 years')::date::text as aniversario,
            (eclesia.hoje() - interval '30 years 3 months')::date::text as outro`,
  );
  ({ inicio, fim, mes } = r.rows[0]);
  const { aniversario, outro } = r.rows[0];

  await membro(c.A.F1, "Ana Filial", 10, aniversario, await diasAtras(5));
  const bruno = await membro(c.A.F1, "Bruno Filial", 2000, outro);
  await comoUsuario(db, c.A.admin, (tx) => tx.query("select public.alterar_situacao_membro($1, 'inativo', 'Mudou de cidade')", [bruno]));
  await membro(c.A.S1, "Carla Sede", 20, aniversario);
  const davi = await membro(c.A.S1, "Davi Sede", 3000, null);
  const t = await umaLinha<{ id: string }>(db, c.A.admin, "select public.solicitar_transferencia($1, $2, null) as id", [davi, c.A.F1]);
  await comoUsuario(db, c.A.admin, (tx) => tx.query("select public.aceitar_transferencia($1)", [t.id]));
  await membro(c.A.S2, "Elisa Dois", 30, aniversario);

  const funcao = await umaLinha<{ id: string }>(db, c.A.admin, "insert into public.funcoes_ministeriais (organizacao_id, nome) values ($1, 'Diácono') returning id", [
    c.A.organizacaoId,
  ]);
  const ana = (await db.query<{ id: string }>("select id from public.membros where nome = 'Ana Filial'")).rows[0].id;
  await comoUsuario(db, c.A.admin, (tx) =>
    tx.query("insert into public.membro_funcoes (organizacao_id, membro_id, funcao_id, data_inicio) values ($1, $2, $3, '2020-01-01')", [c.A.organizacaoId, ana, funcao.id]),
  );
});

describe("totais por unidade", () => {
  it("o administrador da organização vê todas as unidades com os movimentos do período", async () => {
    const linhas = await resumo(c.A.admin);
    const porUnidade = Object.fromEntries(linhas.map((l) => [l.unidade, l]));
    expect(Object.keys(porUnidade).sort()).toEqual(["Filial 1", "Sede 1", "Sede 2"]);
    expect(porUnidade["Filial 1"]).toMatchObject({ ativos: 2, inativos: 1, entradas: 1, saidas: 1, recebidos: 1, enviados: 0, batizados: 1 });
    expect(porUnidade["Sede 1"]).toMatchObject({ ativos: 1, entradas: 1, recebidos: 0, enviados: 1 });
    expect(porUnidade["Sede 2"]).toMatchObject({ ativos: 1, entradas: 1 });
  });

  it("cada perfil vê só as unidades que já pode ver; sem membros, nada", async () => {
    expect((await resumo(c.A.adminIgreja)).map((l) => l.unidade).sort()).toEqual(["Filial 1", "Sede 1"]);
    expect((await resumo(c.A.responsavel)).map((l) => l.unidade)).toEqual(["Filial 1"]);
    expect((await resumo(c.A.consulta)).map((l) => l.unidade)).toEqual(["Sede 2"]);
    expect(await resumo(c.A.financeiro)).toHaveLength(0);
    expect(await resumo(c.B.admin)).toHaveLength(0);
    expect(await resumo(c.plataforma)).toHaveLength(0);
  });

  it("funções em exercício por unidade", async () => {
    expect(await consultar(db, c.A.responsavel, "select unidade, funcao, total from public.relatorio_membros_funcoes($1)", [c.A.organizacaoId])).toEqual([
      { unidade: "Filial 1", funcao: "Diácono", total: 1 },
    ]);
    expect(await consultar(db, c.A.consulta, "select * from public.relatorio_membros_funcoes($1)", [c.A.organizacaoId])).toHaveLength(0);
  });

  it("período inválido é recusado", async () => {
    expect(await erroAo(c.A.admin, "select * from public.relatorio_membros_resumo($1, $2, $3)", [c.A.organizacaoId, fim, inicio])).toMatch(/Período inválido/);
    expect(await erroAo(c.A.admin, "select * from public.relatorio_membros_resumo($1, '2000-01-01', '2026-01-01')", [c.A.organizacaoId])).toMatch(
      /no máximo 10 anos/,
    );
  });
});

describe("listas com nomes", () => {
  it("aniversariantes só com dia e mês, só onde há edição de membros", async () => {
    const doAdmin = await lista(c.A.adminIgreja, "aniversariantes");
    expect(doAdmin.map((l) => l.nome).sort()).toEqual(["Ana Filial", "Carla Sede"]);
    expect(doAdmin[0].data).toMatch(/^\d{2}\/\d{2}$/);
    expect((await lista(c.A.responsavel, "aniversariantes")).map((l) => l.nome)).toEqual(["Ana Filial"]);
    // Consulta tem só leitura de membros: vê totais, nenhuma lista.
    expect(await lista(c.A.consulta, "aniversariantes")).toHaveLength(0);
    expect(await lista(c.A.financeiro, "entradas")).toHaveLength(0);
  });

  it("entradas e saídas do período, sem o motivo da saída", async () => {
    expect((await lista(c.A.adminIgreja, "entradas")).map((l) => l.nome).sort()).toEqual(["Ana Filial", "Carla Sede"]);
    const saidas = await lista(c.A.responsavel, "saidas");
    expect(saidas).toEqual([{ unidade: "Filial 1", nome: "Bruno Filial", data: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/), detalhe: "Inativado" }]);
    expect(JSON.stringify(saidas)).not.toContain("Mudou de cidade");
  });

  it("lista ou mês inválidos são recusados; visitante não executa", async () => {
    expect(await erroAo(c.A.admin, "select * from public.relatorio_membros_lista($1, 'cpfs', $2, $3, 1)", [c.A.organizacaoId, inicio, fim])).toMatch(/Lista inválida/);
    expect(await erroAo(c.A.admin, "select * from public.relatorio_membros_lista($1, 'aniversariantes', null, null, 13)", [c.A.organizacaoId])).toMatch(/Mês inválido/);
    expect(await erroAo(null, "select * from public.relatorio_membros_resumo($1, $2, $3)", [c.A.organizacaoId, inicio, fim])).toMatch(/permission denied/);
    expect(await erroAo(null, "select * from public.relatorio_membros_lista($1, 'entradas', $2, $3, 1)", [c.A.organizacaoId, inicio, fim])).toMatch(/permission denied/);
  });
});
