import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, simularComo, umaLinha } from "../db/banco-de-teste";
import { convidarEAceitar, montarCenario, type Cenario } from "../db/cenario";

/**
 * Secretaria digital (migration 9): links públicos, envio sem login,
 * solicitações só para quem edita, aprovação que cria o membro e recusa com motivo.
 *
 * Níveis no módulo "secretaria": admin da igreja 3 (S1, F1), secretaria 2 (S1, criada aqui),
 * responsável 2 (F1), consulta 1 (S2), financeiro 0.
 */
let db: PGlite;
let c: Cenario;
let secretaria: string;
let linkS1: { id: string; codigo: string };
const CPF = "52998224725";
const VERSAO = "2026-12";

const dados = (extra: object = {}) => JSON.stringify({ nome: "Pessoa Pública", telefone: "11999990000", ...extra });

/** Envia como visitante (sem login). Devolve a mensagem de erro ou null. */
async function enviar(codigo: string, d: string = dados(), consentimento = true): Promise<string | null> {
  try {
    await comoUsuario(db, null, (tx) =>
      tx.query("select public.enviar_solicitacao_cadastro($1, $2, $3, $4)", [codigo, d, consentimento, VERSAO]),
    );
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await simularComo(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function criarLink(usuario: string, unidade: string, extra = "", parametros: unknown[] = []) {
  return umaLinha<{ id: string; codigo: string }>(
    db,
    usuario,
    `insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em${extra ? ", limite_envios" : ""})
     values ($1, $2, 'Cadastro de novos membros', now() + interval '30 days'${extra}) returning id, codigo`,
    [c.A.organizacaoId, unidade, ...parametros],
  );
}

const pendentes = async () =>
  (await db.query<{ id: string }>("select id from public.solicitacoes_cadastro where situacao = 'pendente' order by criado_em")).rows;

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  secretaria = await convidarEAceitar(db, c.A.admin, c.A.organizacaoId, "secretaria@exemplo.test", "secretaria", [], [c.A.S1]);
  linkS1 = await criarLink(secretaria, c.A.S1);
});

describe("links", () => {
  it("o código é gerado pelo banco (64 caracteres aleatórios) e não pode ser escolhido", async () => {
    expect(linkS1.codigo).toMatch(/^[0-9a-f]{64}$/);
    const outro = await criarLink(secretaria, c.A.S1);
    expect(outro.codigo).not.toBe(linkS1.codigo);
    expect(
      await erroAo(secretaria, "insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em, codigo) values ($1, $2, 'X link', now() + interval '1 day', $3)", [
        c.A.organizacaoId,
        c.A.S1,
        "a".repeat(64),
      ]),
    ).toMatch(/permission denied/);
  });

  it("validade obrigatória, futura e de no máximo 1 ano", async () => {
    const sql = "insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em) values ($1, $2, 'Link teste', now() + $3::interval)";
    expect(await erroAo(secretaria, sql, [c.A.organizacaoId, c.A.S1, "-1 day"])).toMatch(/futura/);
    expect(await erroAo(secretaria, sql, [c.A.organizacaoId, c.A.S1, "400 days"])).toMatch(/1 ano/);
    expect(await erroAo(secretaria, sql, [c.A.organizacaoId, c.A.S1, "365 days"])).toBeNull();
  });

  it("só quem edita a secretaria na unidade cria links; consulta vê", async () => {
    const sql = "insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em) values ($1, $2, 'Link teste', now() + interval '1 day')";
    expect(await erroAo(c.A.consulta, sql, [c.A.organizacaoId, c.A.S2])).toMatch(/row-level security/);
    expect(await erroAo(secretaria, sql, [c.A.organizacaoId, c.A.F1])).toMatch(/row-level security/);
    expect(await erroAo(c.A.financeiro, sql, [c.A.organizacaoId, c.A.S1])).toMatch(/row-level security/);
    expect(await erroAo(c.B.admin, sql, [c.A.organizacaoId, c.A.S1])).toMatch(/row-level security/);
    await criarLink(c.A.admin, c.A.S2);
    expect((await consultar(db, c.A.consulta, "select id from public.links_cadastro")).length).toBe(1);
    expect(await consultar(db, c.A.financeiro, "select id from public.links_cadastro")).toEqual([]);
    expect(await consultar(db, c.B.admin, "select id from public.links_cadastro")).toEqual([]);
    expect(await consultar(db, c.plataforma, "select id from public.links_cadastro")).toEqual([]);
  });

  it("envios e código não são alterados pelo usuário; desativado não volta", async () => {
    expect(await erroAo(secretaria, "update public.links_cadastro set envios = 0 where id = $1", [linkS1.id])).toMatch(/permission denied/);
    await simularComo(db, secretaria, async (tx) => {
      await tx.query("update public.links_cadastro set situacao = 'desativado' where id = $1", [linkS1.id]);
      await expect(tx.query("update public.links_cadastro set situacao = 'ativo' where id = $1", [linkS1.id])).rejects.toThrow(/desativado/);
    });
  });
});

describe("envio público (sem login)", () => {
  it("visitante não lê nenhuma tabela", async () => {
    const erro = await comoUsuario(db, null, (tx) => tx.query("select id from public.links_cadastro"))
      .then(() => null)
      .catch((e: Error) => e.message);
    expect(erro).toMatch(/permission denied/);
  });

  it("consulta o link pelo código e vê só título, finalidade, organização, unidade e situação", async () => {
    const { rows } = await comoUsuario(db, null, (tx) => tx.query<{ r: Record<string, unknown> }>("select public.consultar_link_cadastro($1) as r", [linkS1.codigo]));
    expect(Object.keys(rows[0].r).sort()).toEqual(["finalidade", "organizacao", "situacao", "titulo", "unidade"]);
    expect(rows[0].r.situacao).toBe("aberto");
    expect(rows[0].r.finalidade).toBe("cadastro");
    const nada = await comoUsuario(db, null, (tx) => tx.query<{ r: unknown }>("select public.consultar_link_cadastro($1) as r", ["f".repeat(64)]));
    expect(nada.rows[0].r).toBeNull();
  });

  it("exige o aceite do uso dos dados e valida os campos", async () => {
    expect(await enviar(linkS1.codigo, dados(), false)).toMatch(/aceitar/);
    expect(await enviar(linkS1.codigo, dados({ cpf: "52998224724" }))).toMatch(/check constraint/);
    expect(await enviar(linkS1.codigo, dados({ nome: "Al" }))).toMatch(/check constraint/);
    expect(await enviar("0".repeat(64))).toMatch(/inválido/);
    expect(await pendentes()).toEqual([]);
  });

  it("aceita o envio, registra o consentimento e conta o envio no link", async () => {
    expect(await enviar(linkS1.codigo, dados({ cpf: CPF, email: "Pessoa@Exemplo.test" }))).toBeNull();
    const { rows } = await db.query<{ situacao: string; consentimento_versao: string; email: string; membro_id: string | null }>(
      "select situacao, consentimento_versao, email, membro_id from public.solicitacoes_cadastro",
    );
    expect(rows).toEqual([{ situacao: "pendente", consentimento_versao: VERSAO, email: "pessoa@exemplo.test", membro_id: null }]);
    const link = await db.query<{ envios: number }>("select envios from public.links_cadastro where id = $1", [linkS1.id]);
    expect(link.rows[0].envios).toBe(1);
  });

  it("o envio público nunca cria membro", async () => {
    const { rows } = await db.query("select id from public.membros");
    expect(rows).toEqual([]);
  });

  it("respeita o limite de envios do link", async () => {
    const limitado = await criarLink(secretaria, c.A.S1, ", $3", [1]);
    expect(await enviar(limitado.codigo)).toBeNull();
    expect(await enviar(limitado.codigo)).toMatch(/não está mais recebendo/);
  });

  it("link vencido ou desativado não recebe", async () => {
    const vencido = await criarLink(secretaria, c.A.S1);
    await db.exec("set session_replication_role = replica");
    await db.query("update public.links_cadastro set expira_em = now() - interval '1 minute' where id = $1", [vencido.id]);
    await db.exec("set session_replication_role = origin");
    expect(await enviar(vencido.codigo)).toMatch(/não está mais recebendo/);

    const desativado = await criarLink(secretaria, c.A.S1);
    await comoUsuario(db, secretaria, (tx) => tx.query("update public.links_cadastro set situacao = 'desativado' where id = $1", [desativado.id]));
    expect(await enviar(desativado.codigo)).toMatch(/não está mais recebendo/);
    const { rows } = await comoUsuario(db, null, (tx) => tx.query<{ r: { situacao: string } }>("select public.consultar_link_cadastro($1) as r", [desativado.codigo]));
    expect(rows[0].r.situacao).toBe("indisponivel");
  });

  it("no máximo 30 envios por hora por link", async () => {
    const link = await criarLink(secretaria, c.A.S1);
    for (let i = 0; i < 30; i++) expect(await enviar(link.codigo, dados({ nome: `Pessoa ${i} Teste` }))).toBeNull();
    expect(await enviar(link.codigo)).toMatch(/Muitos envios/);
  });
});

describe("análise", () => {
  let solicitacao: string;

  beforeAll(async () => {
    solicitacao = (
      await db.query<{ id: string }>("select id from public.solicitacoes_cadastro where cpf = $1", [CPF])
    ).rows[0].id;
  });

  it("solicitações (dados pessoais) só para quem edita a secretaria na unidade", async () => {
    const sql = "select id from public.solicitacoes_cadastro where id = $1";
    expect((await consultar(db, secretaria, sql, [solicitacao])).length).toBe(1);
    expect((await consultar(db, c.A.adminIgreja, sql, [solicitacao])).length).toBe(1);
    expect(await consultar(db, c.A.consulta, sql, [solicitacao])).toEqual([]);
    expect(await consultar(db, c.A.responsavel, sql, [solicitacao])).toEqual([]);
    expect(await consultar(db, c.A.financeiro, sql, [solicitacao])).toEqual([]);
    expect(await consultar(db, c.B.admin, sql, [solicitacao])).toEqual([]);
    expect(await consultar(db, c.plataforma, sql, [solicitacao])).toEqual([]);
  });

  it("ninguém altera a solicitação diretamente", async () => {
    expect(await erroAo(c.A.admin, "update public.solicitacoes_cadastro set situacao = 'aprovada' where id = $1", [solicitacao])).toMatch(/permission denied/);
    expect(await erroAo(c.A.admin, "insert into public.solicitacoes_cadastro (organizacao_id) values ($1)", [c.A.organizacaoId])).toMatch(/permission denied/);
  });

  it("recusar exige motivo e permissão", async () => {
    expect(await erroAo(secretaria, "select public.recusar_solicitacao_cadastro($1, '')", [solicitacao])).toMatch(/motivo/);
    expect(await erroAo(c.A.consulta, "select public.recusar_solicitacao_cadastro($1, 'Motivo qualquer')", [solicitacao])).toMatch(/sem permissão/);
  });

  it("aprovar cria o membro com os dados enviados e fecha a solicitação", async () => {
    expect(await erroAo(c.A.responsavel, "select public.aprovar_solicitacao_cadastro($1, null)", [solicitacao])).toMatch(/sem permissão/);
    // Secretaria não edita membros em F1.
    expect(await erroAo(secretaria, "select public.aprovar_solicitacao_cadastro($1, $2)", [solicitacao, c.A.F1])).toMatch(/Sem permissão/);

    const { id: membro } = await umaLinha<{ id: string }>(db, secretaria, "select public.aprovar_solicitacao_cadastro($1, null) as id", [solicitacao]);
    const s = await db.query<{ situacao: string; membro_id: string; analisado_por: string }>(
      "select situacao, membro_id, analisado_por from public.solicitacoes_cadastro where id = $1",
      [solicitacao],
    );
    expect(s.rows[0]).toEqual({ situacao: "aprovada", membro_id: membro, analisado_por: secretaria });
    const m = await db.query<{ nome: string; unidade_id: string; cpf: string; criado_por: string }>(
      "select m.nome, m.unidade_id, d.cpf, m.criado_por from public.membros m join public.membros_dados_pessoais d on d.membro_id = m.id where m.id = $1",
      [membro],
    );
    expect(m.rows[0]).toEqual({ nome: "Pessoa Pública", unidade_id: c.A.S1, cpf: CPF, criado_por: secretaria });
    expect(await erroAo(secretaria, "select public.aprovar_solicitacao_cadastro($1, null)", [solicitacao])).toMatch(/já foi analisada/);
  });

  it("duplicado: avisa quem analisa e impede aprovar CPF já cadastrado", async () => {
    expect(await enviar(linkS1.codigo, dados({ cpf: CPF, email: "outra@exemplo.test" }))).toBeNull();
    const nova = (await db.query<{ id: string }>("select id from public.solicitacoes_cadastro where cpf = $1 and situacao = 'pendente'", [CPF])).rows[0].id;
    const { r } = await umaLinha<{ r: Record<string, unknown> }>(db, secretaria, "select public.duplicidades_da_solicitacao($1) as r", [nova]);
    expect(r).toMatchObject({ cpf_de_membro: true, email_de_membro: false });
    expect(await erroAo(secretaria, "select public.aprovar_solicitacao_cadastro($1, null)", [nova])).toMatch(/CPF/);
    expect(await erroAo(c.A.consulta, "select public.duplicidades_da_solicitacao($1)", [nova])).toMatch(/sem permissão/);
    expect(await erroAo(secretaria, "select public.recusar_solicitacao_cadastro($1, 'Já é membro da igreja')", [nova])).toBeNull();
  });

  it("auditoria das solicitações não guarda os valores pessoais", async () => {
    const { rows } = await db.query<{ dados_novos: unknown; dados_anteriores: unknown }>(
      "select dados_novos, dados_anteriores from public.auditoria where tabela = 'solicitacoes_cadastro'",
    );
    expect(rows.length).toBeGreaterThan(0);
    const texto = JSON.stringify(rows);
    for (const valor of [CPF, "Pessoa Pública", "11999990000", "pessoa@exemplo.test"]) expect(texto).not.toContain(valor);
  });
});
