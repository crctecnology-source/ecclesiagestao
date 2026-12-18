import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, umaLinha } from "../db/banco-de-teste";
import { convidarEAceitar, montarCenario, type Cenario } from "../db/cenario";

/**
 * Notificações no painel (migration 13).
 *
 * Vê o aviso quem tem edição (2) no módulo de origem e acesso a "notificacoes"
 * (1) na unidade ou CNPJ do aviso. Níveis em "notificacoes": admin da org. 3,
 * admin da igreja 3, secretaria 2, responsável 1, financeiro 0, consulta 0.
 */
let db: PGlite;
let c: Cenario;
let secS2: string;
const VERSAO = "2026-12";

async function erroAo(usuario: string | null, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await comoUsuario(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

type Aviso = { id: string; tipo: string; titulo: string; resolvida: boolean; referencia_id: string };
const avisos = (usuario: string) =>
  consultar<Aviso>(
    db,
    usuario,
    "select id, tipo, titulo, resolvida_em is not null as resolvida, referencia_id from public.notificacoes order by criado_em, chave",
  );
const contar = (usuario: string, org = c.A.organizacaoId) =>
  umaLinha<{ n: number }>(db, usuario, "select public.atualizar_notificacoes($1) as n", [org]).then((l) => l.n);

async function criarLink(usuario: string, unidade: string, finalidade: "cadastro" | "batismo") {
  return umaLinha<{ codigo: string }>(
    db,
    usuario,
    `insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em, finalidade)
     values ($1, $2, 'Link de teste', now() + interval '30 days', $3) returning codigo`,
    [c.A.organizacaoId, unidade, finalidade],
  ).then((l) => l.codigo);
}

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  secS2 = await convidarEAceitar(db, c.A.admin, c.A.organizacaoId, "secretaria-s2@exemplo.test", "secretaria", [], [c.A.S2]);
});

describe("transferências", () => {
  let transferencia: string;

  it("o pedido avisa quem decide no destino, e mais ninguém da origem", async () => {
    const membro = (
      await umaLinha<{ id: string }>(db, c.A.adminIgreja, "select public.salvar_membro($1, null, $2, $3) as id", [
        c.A.organizacaoId,
        JSON.stringify({ unidade_id: c.A.F1, nome: "Joana Aviso" }),
        JSON.stringify({}),
      ])
    ).id;
    transferencia = (
      await umaLinha<{ id: string }>(db, c.A.adminIgreja, "select public.solicitar_transferencia($1, $2, null) as id", [membro, c.A.S2])
    ).id;

    const doDestino = await avisos(secS2);
    expect(doDestino).toHaveLength(1);
    expect(doDestino[0]).toMatchObject({ tipo: "transferencia_pedida", titulo: "Pedido de transferência: Joana Aviso, vindo de Filial 1", resolvida: false });
    expect(await contar(secS2)).toBe(1);
    expect(await avisos(c.A.admin)).toHaveLength(1);
    for (const u of [c.A.adminIgreja, c.A.responsavel, c.A.financeiro, c.A.consulta, c.B.admin, c.plataforma]) {
      expect(await avisos(u)).toHaveLength(0);
    }
  });

  it("aceitar resolve o pedido e avisa a origem (só quem edita transferências lá)", async () => {
    await comoUsuario(db, secS2, (tx) => tx.query("select public.aceitar_transferencia($1)", [transferencia]));
    expect((await avisos(secS2)).map((a) => a.resolvida)).toEqual([true]);
    expect(await contar(secS2)).toBe(0);

    const daOrigem = await avisos(c.A.adminIgreja);
    expect(daOrigem).toHaveLength(1);
    expect(daOrigem[0]).toMatchObject({ tipo: "transferencia_decidida", titulo: "Transferência aceita: Joana Aviso (Sede 2)", resolvida: false });
    // Responsável da F1 só consulta transferências: não é avisado.
    expect(await avisos(c.A.responsavel)).toHaveLength(0);
  });
});

describe("secretaria e batismo", () => {
  it("solicitação pública avisa quem edita a secretaria na unidade; decidir resolve", async () => {
    const codigo = await criarLink(c.A.adminIgreja, c.A.S1, "cadastro");
    await comoUsuario(db, null, (tx) =>
      tx.query("select public.enviar_solicitacao_cadastro($1, $2, true, $3)", [codigo, JSON.stringify({ nome: "Pessoa Pública", telefone: "11999990000" }), VERSAO]),
    );
    const doAdmin = (await avisos(c.A.adminIgreja)).filter((a) => a.tipo === "solicitacao_cadastro");
    expect(doAdmin).toHaveLength(1);
    expect(doAdmin[0].titulo).toBe("Nova solicitação de cadastro: Pessoa Pública");
    // Financeiro (S1) não tem secretaria nem notificações; responsável não alcança a S1.
    expect(await avisos(c.A.financeiro)).toHaveLength(0);
    expect((await avisos(c.A.responsavel)).filter((a) => a.tipo === "solicitacao_cadastro")).toHaveLength(0);

    await comoUsuario(db, c.A.adminIgreja, (tx) =>
      tx.query("select public.recusar_solicitacao_cadastro($1, 'Cadastro duplicado')", [doAdmin[0].referencia_id]),
    );
    expect((await avisos(c.A.adminIgreja)).find((a) => a.id === doAdmin[0].id)?.resolvida).toBe(true);
  });

  it("inscrição de batismo avisa o responsável da filial (batismo 2, notificações 1)", async () => {
    const codigo = await criarLink(c.A.responsavel, c.A.F1, "batismo");
    await comoUsuario(db, null, (tx) =>
      tx.query("select public.enviar_inscricao_batismo($1, $2, true, $3)", [
        codigo,
        JSON.stringify({ nome: "Candidato Público", data_nascimento: "1990-01-01", telefone: "11999990000", relacao_com_igreja: "frequenta" }),
        VERSAO,
      ]),
    );
    const doResponsavel = await avisos(c.A.responsavel);
    expect(doResponsavel.map((a) => a.tipo)).toEqual(["inscricao_batismo"]);
    expect(doResponsavel[0].titulo).toBe("Nova inscrição de batismo: Candidato Público");
  });
});

describe("vencimento de documentos", () => {
  let tipo: string;
  let docF1: string;

  const documento = (unidade: string | null, cnpj: string | null, titulo: string) =>
    umaLinha<{ id: string }>(
      db,
      c.A.admin,
      "insert into public.documentos (organizacao_id, tipo_id, titulo, unidade_id, pessoa_juridica_id) values ($1, $2, $3, $4, $5) returning id",
      [c.A.organizacaoId, tipo, titulo, unidade, cnpj],
    ).then((l) => l.id);
  const versao = (doc: string, emitidoEm: string, dias: number) =>
    comoUsuario(db, c.A.admin, (tx) =>
      tx.query(
        "insert into public.documento_versoes (organizacao_id, documento_id, emitido_em, validade_quantidade, validade_unidade) values ($1, $2, $3, $4, 'dias')",
        [c.A.organizacaoId, doc, emitidoEm, dias],
      ),
    );
  const diasAtras = async (n: number) =>
    (await db.query<{ d: string }>("select (eclesia.hoje() - $1::int)::text as d", [n])).rows[0].d;

  beforeAll(async () => {
    tipo = (
      await umaLinha<{ id: string }>(db, c.A.admin, "insert into public.tipos_documento (organizacao_id, nome) values ($1, 'Alvará') returning id", [
        c.A.organizacaoId,
      ])
    ).id;
    docF1 = await documento(c.A.F1, null, "Alvará da filial");
    await versao(docF1, await diasAtras(20), 30); // vence em 10 dias
    const docCnpj = await documento(null, c.A.cnpjA, "Estatuto registrado");
    await versao(docCnpj, await diasAtras(40), 30); // venceu há 10 dias
    const longe = await documento(c.A.S1, null, "Licença distante");
    await versao(longe, await diasAtras(0), 365);
  });

  it("abrir o painel cria um aviso por documento e marco, sem repetir", async () => {
    expect(await avisos(c.A.responsavel)).toHaveLength(1); // só a inscrição: nada gerado ainda
    await contar(c.A.responsavel);
    await contar(c.A.responsavel);
    await contar(c.A.adminIgreja);

    const doResponsavel = (await avisos(c.A.responsavel)).filter((a) => a.tipo.startsWith("documento"));
    expect(doResponsavel).toHaveLength(1);
    expect(doResponsavel[0]).toMatchObject({ tipo: "documento_vencendo", referencia_id: docF1 });
    expect(doResponsavel[0].titulo).toMatch(/^Alvará da filial vence em \d{2}\/\d{2}\/\d{4} \(15 dias ou menos\)$/);

    // CNPJ A (S1): admin da igreja vê o vencido; responsável (F1) e financeiro (documentos 1) não.
    const doAdmin = (await avisos(c.A.adminIgreja)).filter((a) => a.tipo.startsWith("documento"));
    expect(doAdmin.map((a) => a.tipo).sort()).toEqual(["documento_vencendo", "documento_vencido"]);
    expect(await avisos(c.A.financeiro)).toHaveLength(0);
    const total = await db.query<{ n: number }>("select count(*)::int as n from public.notificacoes where tipo like 'documento%'");
    expect(total.rows[0].n).toBe(2);
  });

  it("renovar o documento encerra o aviso na próxima abertura", async () => {
    await versao(docF1, await diasAtras(0), 365);
    await contar(c.A.responsavel);
    const doResponsavel = (await avisos(c.A.responsavel)).filter((a) => a.tipo.startsWith("documento"));
    expect(doResponsavel.map((a) => a.resolvida)).toEqual([true]);
  });
});

describe("leitura e proteção", () => {
  it("marcar como lido vale só para o próprio usuário e só no que ele vê", async () => {
    const antes = await contar(c.A.adminIgreja);
    expect(antes).toBeGreaterThan(0);
    const [primeiro] = (await avisos(c.A.adminIgreja)).filter((a) => !a.resolvida);
    const marcados = await umaLinha<{ n: number }>(db, c.A.adminIgreja, "select public.marcar_notificacoes_lidas($1, $2) as n", [
      c.A.organizacaoId,
      [primeiro.id],
    ]);
    expect(marcados.n).toBe(1);
    expect(await contar(c.A.adminIgreja)).toBe(antes - 1);
    // O admin da organização vê o mesmo aviso, que continua não lido para ele.
    expect(await consultar(db, c.A.admin, "select 1 from public.notificacoes_leituras")).toHaveLength(0);

    // O responsável tentando marcar um aviso que não vê: nada acontece.
    const alheio = await umaLinha<{ n: number }>(db, c.A.responsavel, "select public.marcar_notificacoes_lidas($1, $2) as n", [
      c.A.organizacaoId,
      [primeiro.id],
    ]);
    expect(alheio.n).toBe(0);

    await comoUsuario(db, c.A.adminIgreja, (tx) => tx.query("select public.marcar_notificacoes_lidas($1)", [c.A.organizacaoId]));
    expect(await contar(c.A.adminIgreja)).toBe(0);
  });

  it("ninguém grava direto; outra organização e visitante não usam as funções", async () => {
    const id = (await db.query<{ id: string }>("select id from public.notificacoes limit 1")).rows[0].id;
    expect(await erroAo(c.A.admin, "update public.notificacoes set resolvida_em = now() where id = $1", [id])).toMatch(/permission denied/);
    expect(
      await erroAo(
        c.A.admin,
        "insert into public.notificacoes (organizacao_id, tipo, modulo, unidade_id, titulo, link, referencia_id, chave) values ($1, 'inscricao_batismo', 'batismo', $2, 'Falso', '/painel/x', gen_random_uuid(), 'x')",
        [c.A.organizacaoId, c.A.S1],
      ),
    ).toMatch(/permission denied/);
    expect(
      await erroAo(c.A.admin, "insert into public.notificacoes_leituras (notificacao_id, usuario_id) values ($1, $2)", [id, c.A.adminIgreja]),
    ).toMatch(/permission denied/);
    expect(await contar(c.B.admin)).toBe(0);
    expect(await erroAo(c.B.admin, "select public.marcar_notificacoes_lidas($1)", [c.A.organizacaoId])).toMatch(/Sem permissão/);
    expect(await erroAo(null, "select public.atualizar_notificacoes($1)", [c.A.organizacaoId])).toMatch(/permission denied/);
    expect(await erroAo(c.plataforma, "select public.marcar_notificacoes_lidas($1)", [c.A.organizacaoId])).toMatch(/Sem permissão/);
  });
});
