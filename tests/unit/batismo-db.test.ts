import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, simularComo, umaLinha } from "../db/banco-de-teste";
import { montarCenario, type Cenario } from "../db/cenario";

/**
 * Batismo (migration 10): links de batismo, inscrição sem login (com regras para
 * menores), condução só por quem edita, celebrações e registro do batismo.
 *
 * Níveis no módulo "batismo": admin da igreja 3 (S1, F1), responsável 2 (F1),
 * consulta 1 (S2), financeiro 0. Em "membros": responsável 2 (F1).
 */
let db: PGlite;
let c: Cenario;
let linkF1: { id: string; codigo: string };
let linkCadastroF1: { id: string; codigo: string };
const CPF = "52998224725";
const VERSAO = "2026-12";
const anoAtual = new Date().getFullYear();
const NASC_ADULTO = "1990-05-10";
const NASC_MENOR = `${anoAtual - 10}-01-01`;

const dados = (extra: object = {}) =>
  JSON.stringify({ nome: "Candidato Público", data_nascimento: NASC_ADULTO, telefone: "11999990000", relacao_com_igreja: "frequenta", ...extra });

/** Envia como visitante (sem login). Devolve a mensagem de erro ou null. */
async function inscrever(codigo: string, d: string = dados(), consentimento = true): Promise<string | null> {
  try {
    await comoUsuario(db, null, (tx) => tx.query("select public.enviar_inscricao_batismo($1, $2, $3, $4)", [codigo, d, consentimento, VERSAO]));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await comoUsuario(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function criarLink(usuario: string, unidade: string, finalidade: "cadastro" | "batismo" = "batismo") {
  return umaLinha<{ id: string; codigo: string }>(
    db,
    usuario,
    `insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em, finalidade)
     values ($1, $2, 'Inscrição para o batismo', now() + interval '30 days', $3) returning id, codigo`,
    [c.A.organizacaoId, unidade, finalidade],
  );
}

async function criarCelebracao(usuario: string, unidade: string, dias: number) {
  return (
    await umaLinha<{ id: string }>(
      db,
      usuario,
      `insert into public.celebracoes_batismo (organizacao_id, unidade_id, data, local)
       values ($1, $2, eclesia.hoje() + $3::int, 'Templo') returning id`,
      [c.A.organizacaoId, unidade, dias],
    )
  ).id;
}

/** Última inscrição enviada (lida como superusuário). */
async function ultima() {
  return (
    await db.query<{ id: string; situacao: string; consentimento_por: string; celebracao_id: string | null; membro_id: string | null }>(
      "select id, situacao, consentimento_por, celebracao_id, membro_id from public.inscricoes_batismo order by criado_em desc, id limit 1",
    )
  ).rows[0];
}

const rpc = (usuario: string, sql: string, parametros: unknown[]) => erroAo(usuario, `select ${sql}`, parametros);

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
  linkF1 = await criarLink(c.A.responsavel, c.A.F1);
  linkCadastroF1 = await criarLink(c.A.responsavel, c.A.F1, "cadastro");
});

describe("links de batismo", () => {
  it("seguem a permissão do módulo de batismo", async () => {
    const sql = `insert into public.links_cadastro (organizacao_id, unidade_id, titulo, expira_em, finalidade)
                 values ($1, $2, 'Batismo', now() + interval '1 day', 'batismo')`;
    expect(await erroAo(c.A.financeiro, sql, [c.A.organizacaoId, c.A.S1])).toMatch(/row-level security/);
    expect(await erroAo(c.A.consulta, sql, [c.A.organizacaoId, c.A.S2])).toMatch(/row-level security/);
    expect(await erroAo(c.A.responsavel, sql, [c.A.organizacaoId, c.A.S1])).toMatch(/row-level security/);
    await criarLink(c.A.admin, c.A.S2);
    const vistos = await consultar<{ finalidade: string }>(db, c.A.consulta, "select finalidade from public.links_cadastro");
    expect(vistos.map((l) => l.finalidade)).toEqual(["batismo"]);
  });

  it("a finalidade não muda", async () => {
    expect(await erroAo(c.A.responsavel, "update public.links_cadastro set finalidade = 'cadastro' where id = $1", [linkF1.id])).toMatch(
      /permission denied/,
    );
  });

  it("cada função pública só aceita links da própria finalidade", async () => {
    expect(await inscrever(linkCadastroF1.codigo)).toMatch(/Link inválido/);
    const erro = await comoUsuario(db, null, (tx) =>
      tx.query("select public.enviar_solicitacao_cadastro($1, $2, true, $3)", [linkF1.codigo, JSON.stringify({ nome: "Fulano Teste" }), VERSAO]),
    )
      .then(() => null)
      .catch((e: Error) => e.message);
    expect(erro).toMatch(/Link inválido/);
    const { rows } = await comoUsuario(db, null, (tx) => tx.query<{ r: { finalidade: string } }>("select public.consultar_link_cadastro($1) as r", [linkF1.codigo]));
    expect(rows[0].r.finalidade).toBe("batismo");
  });
});

describe("inscrição pública (sem login)", () => {
  it("visitante não lê as tabelas do batismo", async () => {
    for (const tabela of ["inscricoes_batismo", "celebracoes_batismo"]) {
      const erro = await comoUsuario(db, null, (tx) => tx.query(`select id from public.${tabela}`))
        .then(() => null)
        .catch((e: Error) => e.message);
      expect(erro).toMatch(/permission denied/);
    }
  });

  it("exige aceite, nascimento e um contato", async () => {
    expect(await inscrever(linkF1.codigo, dados(), false)).toMatch(/aceitar/);
    expect(await inscrever(linkF1.codigo, dados({ data_nascimento: null }))).toMatch(/null value|data_nascimento/);
    expect(await inscrever(linkF1.codigo, dados({ telefone: null }))).toMatch(/check constraint/);
    expect(await inscrever(linkF1.codigo, dados({ data_nascimento: `${anoAtual + 1}-01-01` }))).toMatch(/futuro/);
  });

  it("adulto: aceite do próprio candidato; inscrição pendente e envio contado", async () => {
    expect(await inscrever(linkF1.codigo, dados({ cpf: CPF }))).toBeNull();
    const i = await ultima();
    expect(i.situacao).toBe("pendente");
    expect(i.consentimento_por).toBe("titular");
    expect((await db.query<{ envios: number }>("select envios from public.links_cadastro where id = $1", [linkF1.id])).rows[0].envios).toBe(1);
  });

  it("menor: exige o responsável e o aceite fica em nome dele", async () => {
    expect(await inscrever(linkF1.codigo, dados({ nome: "Criança Teste", data_nascimento: NASC_MENOR }))).toMatch(/responsável/);
    expect(
      await inscrever(
        linkF1.codigo,
        dados({ nome: "Criança Teste", data_nascimento: NASC_MENOR, responsavel_nome: "Mãe Teste", responsavel_telefone: "11988887777" }),
      ),
    ).toBeNull();
    expect((await ultima()).consentimento_por).toBe("responsavel");
  });

  it("nunca cria membro", async () => {
    expect((await db.query("select id from public.membros")).rows).toEqual([]);
  });
});

describe("quem vê e quem conduz", () => {
  it("inscrições só para quem edita o batismo na unidade", async () => {
    expect((await consultar(db, c.A.responsavel, "select id from public.inscricoes_batismo")).length).toBe(2);
    expect((await consultar(db, c.A.adminIgreja, "select id from public.inscricoes_batismo")).length).toBe(2);
    for (const quem of [c.A.consulta, c.A.financeiro, c.B.admin, c.plataforma]) {
      expect(await consultar(db, quem, "select id from public.inscricoes_batismo")).toEqual([]);
    }
  });

  it("ninguém altera a inscrição direto na tabela", async () => {
    const i = await ultima();
    expect(await erroAo(c.A.responsavel, "update public.inscricoes_batismo set situacao = 'aprovada' where id = $1", [i.id])).toMatch(/permission denied/);
    expect(await rpc(c.A.consulta, "public.aprovar_inscricao_batismo($1)", [i.id])).toMatch(/sem permissão/);
    expect(await rpc(c.B.admin, "public.aprovar_inscricao_batismo($1)", [i.id])).toMatch(/sem permissão/);
  });

  it("alerta de duplicado sem revelar quem é", async () => {
    const membro = await umaLinha<{ id: string }>(
      db,
      c.A.adminIgreja,
      "insert into public.membros (organizacao_id, unidade_id, nome) values ($1, $2, 'Membro Batizado') returning id",
      [c.A.organizacaoId, c.A.S1],
    );
    await comoUsuario(db, c.A.adminIgreja, (tx) =>
      tx.query("insert into public.membros_dados_pessoais (membro_id, organizacao_id, cpf, data_batismo) values ($1, $2, $3, '2010-03-01')", [
        membro.id,
        c.A.organizacaoId,
        CPF,
      ]),
    );
    const adulto = (await db.query<{ id: string }>("select id from public.inscricoes_batismo where cpf = $1", [CPF])).rows[0];
    const { rows } = await comoUsuario(db, c.A.responsavel, (tx) => tx.query<{ r: Record<string, unknown> }>("select public.duplicidades_da_inscricao($1) as r", [adulto.id]));
    expect(rows[0].r).toEqual({ cpf_de_membro: true, nome_e_nascimento_de_membro: false, membro_ja_batizado: true, outras_inscricoes_abertas: 0 });
  });
});

describe("fluxo até o batismo", () => {
  let adulto: string;
  let menor: string;
  let futura: string;
  let hojeCel: string;

  beforeAll(async () => {
    adulto = (await db.query<{ id: string }>("select id from public.inscricoes_batismo where cpf = $1", [CPF])).rows[0].id;
    menor = (await db.query<{ id: string }>("select id from public.inscricoes_batismo where consentimento_por = 'responsavel'")).rows[0].id;
    futura = await criarCelebracao(c.A.responsavel, c.A.F1, 10);
    hojeCel = await criarCelebracao(c.A.responsavel, c.A.F1, 0);
  });

  it("celebrações: consulta vê; só quem edita cria; data até 2 anos à frente", async () => {
    expect(await erroAo(c.A.financeiro, "insert into public.celebracoes_batismo (organizacao_id, unidade_id, data) values ($1, $2, current_date)", [c.A.organizacaoId, c.A.S1])).toMatch(
      /row-level security/,
    );
    expect(
      await erroAo(c.A.responsavel, "insert into public.celebracoes_batismo (organizacao_id, unidade_id, data) values ($1, $2, current_date + 800)", [
        c.A.organizacaoId,
        c.A.F1,
      ]),
    ).toMatch(/2 anos/);
    await criarCelebracao(c.A.admin, c.A.S2, 5);
    expect((await consultar(db, c.A.consulta, "select id from public.celebracoes_batismo")).length).toBe(1);
    expect(await consultar(db, c.A.financeiro, "select id from public.celebracoes_batismo")).toEqual([]);
  });

  it("recusa exige motivo; pendente não é agendada nem batizada", async () => {
    expect(await rpc(c.A.responsavel, "public.recusar_inscricao_batismo($1, $2)", [menor, "x"])).toMatch(/motivo/);
    expect(await rpc(c.A.responsavel, "public.agendar_inscricao_batismo($1, $2)", [adulto, futura])).toMatch(/aprovados/);
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, null, null)", [adulto])).toMatch(/aprovados/);
  });

  it("aprovação é manual e registra quem aprovou", async () => {
    expect(await rpc(c.A.responsavel, "public.aprovar_inscricao_batismo($1)", [adulto])).toBeNull();
    expect(await rpc(c.A.responsavel, "public.aprovar_inscricao_batismo($1)", [adulto])).toMatch(/já foi analisada/);
    const { rows } = await db.query<{ analisado_por: string }>("select analisado_por from public.inscricoes_batismo where id = $1", [adulto]);
    expect(rows[0].analisado_por).toBe(c.A.responsavel);
  });

  it("preparação: data entre a inscrição e hoje; pode desmarcar", async () => {
    expect(await rpc(c.A.responsavel, "public.registrar_preparacao_batismo($1, eclesia.hoje() + 1)", [adulto])).toMatch(/entre a inscrição e hoje/);
    expect(await rpc(c.A.responsavel, "public.registrar_preparacao_batismo($1, eclesia.hoje())", [adulto])).toBeNull();
  });

  it("batismo só a partir da data da celebração", async () => {
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, null, null)", [adulto])).toMatch(/celebração antes/);
    expect(await rpc(c.A.responsavel, "public.agendar_inscricao_batismo($1, $2)", [adulto, futura])).toBeNull();
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, null, null)", [adulto])).toMatch(/a partir da data/);
  });

  it("criar membro com CPF já cadastrado é recusado; ligar a membro já batizado em outra data também", async () => {
    expect(await rpc(c.A.responsavel, "public.agendar_inscricao_batismo($1, $2)", [adulto, hojeCel])).toBeNull();
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, null, $2)", [adulto, c.A.F1])).toMatch(/CPF/);
    const existente = (await db.query<{ id: string }>("select id from public.membros where nome = 'Membro Batizado'")).rows[0].id;
    // O responsável não edita membros da S1.
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, $2, null)", [adulto, existente])).toMatch(/sem permissão/);
    expect(await rpc(c.A.adminIgreja, "public.registrar_batismo($1, $2, null)", [adulto, existente])).toMatch(/outra data de batismo/);
  });

  it("registra ligando a membro sem data: a data da celebração vai para a ficha", async () => {
    const membro = await umaLinha<{ id: string }>(
      db,
      c.A.responsavel,
      "insert into public.membros (organizacao_id, unidade_id, nome) values ($1, $2, 'Membro Sem Ficha') returning id",
      [c.A.organizacaoId, c.A.F1],
    );
    expect(await rpc(c.A.responsavel, "public.registrar_batismo($1, $2, null)", [adulto, membro.id])).toBeNull();
    const { rows } = await db.query<{ data_batismo: string; hoje: string }>(
      "select d.data_batismo::text, eclesia.hoje()::text as hoje from public.membros_dados_pessoais d where d.membro_id = $1",
      [membro.id],
    );
    expect(rows[0].data_batismo).toBe(rows[0].hoje);
    const i = (await db.query<{ situacao: string; membro_id: string; registrado_por: string }>("select situacao, membro_id, registrado_por from public.inscricoes_batismo where id = $1", [adulto])).rows[0];
    expect(i).toEqual({ situacao: "batizada", membro_id: membro.id, registrado_por: c.A.responsavel });
    expect(await rpc(c.A.responsavel, "public.desistir_inscricao_batismo($1, $2)", [adulto, "Mudou de ideia"])).toMatch(/aprovados/);
  });

  it("registra criando o membro com os dados da inscrição (menor, com responsável)", async () => {
    await comoUsuario(db, c.A.responsavel, async (tx) => {
      await tx.query("select public.aprovar_inscricao_batismo($1)", [menor]);
      await tx.query("select public.agendar_inscricao_batismo($1, $2)", [menor, hojeCel]);
    });
    const { rows } = await comoUsuario(db, c.A.responsavel, (tx) => tx.query<{ id: string }>("select public.registrar_batismo($1, null, $2) as id", [menor, c.A.F1]));
    const m = (
      await db.query<{ nome: string; unidade_id: string; criado_por: string; nasc: string; batismo: string }>(
        `select m.nome, m.unidade_id, m.criado_por, d.data_nascimento::text as nasc, d.data_batismo::text as batismo
         from public.membros m join public.membros_dados_pessoais d on d.membro_id = m.id where m.id = $1`,
        [rows[0].id],
      )
    ).rows[0];
    expect(m).toMatchObject({ nome: "Criança Teste", unidade_id: c.A.F1, criado_por: c.A.responsavel, nasc: NASC_MENOR });
  });

  it("cancelar celebração com batismo registrado é recusado; encerrar devolve quem faltou", async () => {
    expect(await inscrever(linkF1.codigo, dados({ nome: "Faltou Teste", telefone: "11977776666" }))).toBeNull();
    const faltou = (await ultima()).id;
    await comoUsuario(db, c.A.responsavel, async (tx) => {
      await tx.query("select public.aprovar_inscricao_batismo($1)", [faltou]);
      await tx.query("select public.agendar_inscricao_batismo($1, $2)", [faltou, hojeCel]);
    });
    expect(await rpc(c.A.responsavel, "public.cancelar_celebracao_batismo($1, $2)", [hojeCel, "Chuva forte"])).toMatch(/encerre/);
    expect(await rpc(c.A.responsavel, "public.encerrar_celebracao_batismo($1)", [futura])).toMatch(/a partir da data/);
    expect(await rpc(c.A.responsavel, "public.encerrar_celebracao_batismo($1)", [hojeCel])).toBeNull();
    expect((await ultima()).celebracao_id).toBeNull();
    expect(await erroAo(c.A.responsavel, "update public.celebracoes_batismo set local = 'Outro' where id = $1", [hojeCel])).toMatch(/não muda/);
    expect(await rpc(c.A.responsavel, "public.agendar_inscricao_batismo($1, $2)", [faltou, hojeCel])).toMatch(/não está mais agendada/);
  });

  it("cancelar exige motivo e devolve os candidatos; desistência exige motivo", async () => {
    const faltou = (await ultima()).id;
    expect(await rpc(c.A.responsavel, "public.agendar_inscricao_batismo($1, $2)", [faltou, futura])).toBeNull();
    expect(await rpc(c.A.responsavel, "public.cancelar_celebracao_batismo($1, $2)", [futura, ""])).toMatch(/motivo/);
    expect(await rpc(c.A.responsavel, "public.cancelar_celebracao_batismo($1, $2)", [futura, "Reforma do templo"])).toBeNull();
    expect((await ultima()).celebracao_id).toBeNull();
    expect(await rpc(c.A.responsavel, "public.desistir_inscricao_batismo($1, $2)", [faltou, ""])).toMatch(/motivo/);
    expect(await rpc(c.A.responsavel, "public.desistir_inscricao_batismo($1, $2)", [faltou, "Mudou de cidade"])).toBeNull();
    expect((await ultima()).situacao).toBe("desistiu");
  });

  it("a auditoria das inscrições guarda só os nomes dos campos", async () => {
    const { rows } = await db.query<{ dados_novos: Record<string, unknown> }>(
      "select dados_novos from public.auditoria where tabela = 'inscricoes_batismo' and operacao = 'INSERT' limit 1",
    );
    expect(rows[0].dados_novos.valores_registrados).toBe(false);
    expect(JSON.stringify(rows[0].dados_novos)).not.toContain("Candidato");
  });
});

describe("dados enviados não mudam", () => {
  it("nem por quem tem acesso total", async () => {
    const i = await ultima();
    await expect(
      simularComo(db, c.A.admin, (tx) => tx.query("select public.recusar_inscricao_batismo($1, 'Motivo qualquer')", [i.id])),
    ).rejects.toThrow(/já foi analisada/);
    await expect(db.query("update public.inscricoes_batismo set nome = 'Outro Nome' where id = $1", [i.id])).rejects.toThrow(/encerrada/);
  });
});
