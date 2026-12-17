import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, umaLinha } from "../db/banco-de-teste";
import { convidarEAceitar, montarCenario, type Cenario } from "../db/cenario";

/**
 * Transferências de membros (migration 12).
 *
 * Níveis em "transferencias": admin da igreja 3 (I1: S1, F1), secretaria 2
 * (secS2 na Sede 2, igreja I2), responsável 1 (F1), consulta 1 (S2), financeiro 0.
 */
let db: PGlite;
let c: Cenario;
let secS2: string;
let membro: string;

async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await comoUsuario(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

const solicitar = (usuario: string, destino: string, obs: string | null = "Mudou de bairro") =>
  umaLinha<{ id: string }>(db, usuario, "select public.solicitar_transferencia($1, $2, $3) as id", [membro, destino, obs]).then((l) => l.id);

const membroAtual = async () =>
  (await db.query<{ unidade_id: string; situacao: string }>("select unidade_id, situacao from public.membros where id = $1", [membro])).rows[0];

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  secS2 = await convidarEAceitar(db, c.A.admin, c.A.organizacaoId, "secretaria-s2@exemplo.test", "secretaria", [], [c.A.S2]);
  membro = (
    await umaLinha<{ id: string }>(
      db,
      c.A.adminIgreja,
      "select public.salvar_membro($1, null, $2, $3) as id",
      [
        c.A.organizacaoId,
        JSON.stringify({ unidade_id: c.A.F1, nome: "Maria Transferida", membro_desde: "2015-03-01" }),
        JSON.stringify({ data_nascimento: "1990-04-12", data_batismo: "2008-11-30", telefone: "11988887777" }),
      ],
    )
  ).id;
  const funcao = await umaLinha<{ id: string }>(
    db,
    c.A.admin,
    "insert into public.funcoes_ministeriais (organizacao_id, nome) values ($1, 'Diaconisa') returning id",
    [c.A.organizacaoId],
  );
  await comoUsuario(db, c.A.adminIgreja, (tx) =>
    tx.query("insert into public.membro_funcoes (organizacao_id, membro_id, funcao_id, data_inicio) values ($1, $2, $3, '2020-01-01')", [
      c.A.organizacaoId,
      membro,
      funcao.id,
    ]),
  );
});

describe("unidades para escolher o destino", () => {
  it("quem usa transferências vê as unidades ativas da organização; os demais, nada", async () => {
    const nomes = async (quem: string) =>
      (await consultar<{ nome: string }>(db, quem, "select nome from public.unidades_para_transferencia($1)", [c.A.organizacaoId])).map((u) => u.nome);
    expect((await nomes(secS2)).sort()).toEqual(["Filial 1", "Sede 1", "Sede 2"]);
    expect(await nomes(c.A.consulta)).toHaveLength(3);
    expect(await nomes(c.A.financeiro)).toEqual([]);
    expect(await nomes(c.B.admin)).toEqual([]);
  });
});

describe("pedido interno", () => {
  it("editar o cadastro não leva o membro a outra igreja", async () => {
    expect(await erroAo(c.A.admin, "update public.membros set unidade_id = $2 where id = $1", [membro, c.A.S2])).toMatch(/use a transferência/);
  });

  it("só edição na origem pede; a tabela não aceita gravação direta", async () => {
    expect(await erroAo(c.A.responsavel, "select public.solicitar_transferencia($1, $2, null)", [membro, c.A.S2])).toMatch(/sem permissão/);
    expect(await erroAo(secS2, "select public.solicitar_transferencia($1, $2, null)", [membro, c.A.S2])).toMatch(/sem permissão/);
    expect(await erroAo(c.A.adminIgreja, "select public.solicitar_transferencia($1, $2, null)", [membro, c.A.F1])).toMatch(/já é desta unidade/);
    expect(
      await erroAo(
        c.A.admin,
        `insert into public.transferencias_membros (organizacao_id, membro_id, tipo, unidade_origem_id, unidade_destino_id, nome_membro, situacao)
         values ($1, $2, 'interna', $3, $4, 'X', 'pendente')`,
        [c.A.organizacaoId, membro, c.A.F1, c.A.S2],
      ),
    ).toMatch(/permission denied/);
    await solicitar(c.A.adminIgreja, c.A.S2);
    expect(await erroAo(c.A.adminIgreja, "select public.solicitar_transferencia($1, $2, null)", [membro, c.A.S1])).toMatch(/pendente/);
  });

  it("origem e destino leem o pedido; os demais, não", async () => {
    const ve = async (quem: string) => (await consultar(db, quem, "select id from public.transferencias_membros")).length;
    expect(await ve(c.A.adminIgreja)).toBe(1);
    expect(await ve(c.A.responsavel)).toBe(1);
    expect(await ve(secS2)).toBe(1);
    expect(await ve(c.A.consulta)).toBe(1);
    expect(await ve(c.A.financeiro)).toBe(0);
    expect(await ve(c.B.admin)).toBe(0);
    expect(await ve(c.plataforma)).toBe(0);
  });

  it("antes de aceitar, o destino vê só os dados básicos, e só com edição", async () => {
    const { id } = (await db.query<{ id: string }>("select id from public.transferencias_membros where situacao = 'pendente'")).rows[0];
    expect(await consultar(db, secS2, "select id from public.membros where id = $1", [membro])).toEqual([]);
    const dados = await consultar(db, secS2, "select nome, data_nascimento::text, data_batismo::text, membro_desde::text, situacao from public.dados_para_transferencia($1)", [id]);
    expect(dados).toEqual([{ nome: "Maria Transferida", data_nascimento: "1990-04-12", data_batismo: "2008-11-30", membro_desde: "2015-03-01", situacao: "ativo" }]);
    expect(await consultar(db, c.A.consulta, "select * from public.dados_para_transferencia($1)", [id])).toEqual([]);
    expect(await consultar(db, c.A.financeiro, "select * from public.dados_para_transferencia($1)", [id])).toEqual([]);
  });

  it("aceitar exige edição no destino; muda a unidade e encerra as funções", async () => {
    const { id } = (await db.query<{ id: string }>("select id from public.transferencias_membros where situacao = 'pendente'")).rows[0];
    expect(await erroAo(c.A.adminIgreja, "select public.aceitar_transferencia($1)", [id])).toMatch(/unidade de destino/);
    expect(await erroAo(c.A.consulta, "select public.aceitar_transferencia($1)", [id])).toMatch(/unidade de destino/);
    expect(await erroAo(secS2, "select public.aceitar_transferencia($1)", [id])).toBeNull();

    expect(await membroAtual()).toEqual({ unidade_id: c.A.S2, situacao: "ativo" });
    const t = (await db.query<{ situacao: string; data: string; decidido_por: string }>(
      "select situacao, data_transferencia::text as data, decidido_por from public.transferencias_membros where id = $1",
      [id],
    )).rows[0];
    expect(t).toMatchObject({ situacao: "concluida", decidido_por: secS2 });
    const funcoes = await db.query<{ data_fim: string | null }>("select data_fim::text from public.membro_funcoes where membro_id = $1", [membro]);
    expect(funcoes.rows).toEqual([{ data_fim: t.data }]);

    // Agora o destino vê a ficha completa; a origem só o histórico da transferência.
    expect(await consultar(db, secS2, "select telefone from public.membros_dados_pessoais where membro_id = $1", [membro])).toEqual([{ telefone: "11988887777" }]);
    expect(await consultar(db, c.A.adminIgreja, "select id from public.membros where id = $1", [membro])).toEqual([]);
    expect(await consultar(db, c.A.adminIgreja, "select nome_membro from public.transferencias_membros where id = $1", [id])).toEqual([
      { nome_membro: "Maria Transferida" },
    ]);
    expect(await consultar(db, secS2, "select * from public.dados_para_transferencia($1)", [id])).toEqual([]);
    expect(await erroAo(secS2, "select public.aceitar_transferencia($1)", [id])).toMatch(/já foi decidida/);
    await expect(db.query("update public.transferencias_membros set situacao = 'cancelada' where id = $1", [id])).rejects.toThrow(/já decidida/);
  });

  it("recusa exige motivo e edição no destino; cancelamento é da origem", async () => {
    const recusar = await solicitar(secS2, c.A.F1, null);
    expect(await erroAo(c.A.responsavel, "select public.recusar_transferencia($1, 'Sem vaga no momento')", [recusar])).toMatch(/unidade de destino/);
    expect(await erroAo(c.A.adminIgreja, "select public.recusar_transferencia($1, 'x')", [recusar])).toMatch(/motivo/);
    expect(await erroAo(c.A.adminIgreja, "select public.recusar_transferencia($1, 'Não conhecemos a pessoa')", [recusar])).toBeNull();
    expect(await membroAtual()).toMatchObject({ unidade_id: c.A.S2 });

    const cancelar = await solicitar(secS2, c.A.S1, null);
    expect(await erroAo(c.A.adminIgreja, "select public.cancelar_transferencia($1)", [cancelar])).toMatch(/unidade de origem/);
    expect(await erroAo(secS2, "select public.cancelar_transferencia($1)", [cancelar])).toBeNull();
    const { rows } = await db.query<{ situacao: string; motivo_recusa: string | null }>(
      "select situacao, motivo_recusa from public.transferencias_membros where id in ($1, $2) order by situacao",
      [recusar, cancelar],
    );
    expect(rows).toEqual([
      { situacao: "cancelada", motivo_recusa: null },
      { situacao: "recusada", motivo_recusa: "Não conhecemos a pessoa" },
    ]);
  });
});

describe("saída para outra igreja", () => {
  const registrar = (usuario: string, data: string, destino = "Igreja Batista do Centro") =>
    erroAo(usuario, "select public.registrar_saida_externa($1, $2, 'Campinas/SP', $3::date, null)", [membro, destino, data]);

  it("pendente interna bloqueia; data no futuro e destino vazio são recusados", async () => {
    const pendente = await solicitar(secS2, c.A.S1, null);
    expect(await registrar(secS2, "2026-01-10")).toMatch(/pendente/);
    await comoUsuario(db, secS2, (tx) => tx.query("select public.cancelar_transferencia($1)", [pendente]));
    expect(await registrar(secS2, "2999-01-01")).toMatch(/futuro/);
    expect(await registrar(secS2, "2026-01-10", "  ")).toMatch(/igreja de destino/);
    expect(await registrar(c.A.consulta, "2026-01-10")).toMatch(/sem permissão/);
  });

  it("marca o membro como transferido, com histórico; não transfere de novo", async () => {
    expect(await registrar(secS2, "2026-01-10")).toBeNull();
    expect(await membroAtual()).toEqual({ unidade_id: c.A.S2, situacao: "transferido" });
    const hist = await db.query<{ situacao_nova: string; motivo: string }>(
      "select situacao_nova, motivo from public.membros_situacoes where membro_id = $1 order by criado_em desc limit 1",
      [membro],
    );
    expect(hist.rows[0]).toEqual({ situacao_nova: "transferido", motivo: "Transferido para Igreja Batista do Centro" });
    expect(await registrar(secS2, "2026-01-10")).toMatch(/já foi transferido/);
    expect(await erroAo(secS2, "select public.solicitar_transferencia($1, $2, null)", [membro, c.A.S1])).toMatch(/ativos/);
  });

  it("quem volta é reativado pela situação do membro", async () => {
    await comoUsuario(db, secS2, (tx) => tx.query("select public.alterar_situacao_membro($1, 'ativo', null)", [membro]));
    expect(await membroAtual()).toMatchObject({ situacao: "ativo" });
  });

  it("auditoria das transferências guarda só os nomes dos campos", async () => {
    const { rows } = await db.query<{ valores: boolean }>(
      "select (dados_novos ->> 'valores_registrados')::boolean as valores from public.auditoria where tabela = 'transferencias_membros'",
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.valores === false)).toBe(true);
  });
});
