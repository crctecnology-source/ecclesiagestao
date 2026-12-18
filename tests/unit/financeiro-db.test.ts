import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, simularComo, umaLinha } from "../db/banco-de-teste";
import { montarCenario, type Cenario } from "../db/cenario";

/**
 * Módulo financeiro (migration 7): permissões por perfil, isolamento, regras do
 * livro caixa, fechamento mensal e comprovantes no Storage — sempre pela RLS real.
 *
 * Além do cenário padrão: a Filial 1 passa a usar o CNPJ da Sede 1 (mesmo livro
 * caixa) e é criada uma congregação sem CNPJ.
 */
let db: PGlite;
let c: Cenario;
let receitaA: string;
let despesaA: string;
let caixaA: string; // CNPJ A (Sede 1 e Filial 1)
let bancoA2: string; // CNPJ A2 (Sede 2)
let lancS1: string; // receita na Sede 1, janeiro
let lancF1: string; // receita na Filial 1, janeiro
let lancS2: string; // despesa na Sede 2, janeiro
let semCnpj: string; // congregação sem CNPJ

const inserirComo = (usuario: string, sql: string, parametros: unknown[]) =>
  umaLinha<{ id: string }>(db, usuario, sql, parametros).then((l) => l.id);

const lancar = (usuario: string, unidade: string, conta: string, categoria: string, tipo: string, data: string, valor: string) =>
  inserirComo(
    usuario,
    `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
     values ($1, $2, $3, $4, $5, $6, 'Lançamento de exemplo', $7) returning id`,
    [c.A.organizacaoId, unidade, conta, categoria, tipo, data, valor],
  );

/** Executa e devolve a mensagem de erro (ou null se deu certo); nada fica gravado. */
async function erroAo(usuario: string, sql: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await simularComo(db, usuario, (tx) => tx.query(sql, parametros));
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
}

const idsVisiveis = async (usuario: string, tabela: string) =>
  (await consultar<{ id: string }>(db, usuario, `select id from public.${tabela}`)).map((l) => l.id).sort();

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);

  await umaLinha(db, c.A.admin, "update public.unidades set pessoa_juridica_id = $1 where id = $2 returning id", [c.A.cnpjA, c.A.F1]);
  semCnpj = await inserirComo(
    c.A.admin,
    "insert into public.unidades (organizacao_id, igreja_id, tipo, nome, unidade_superior_id) values ($1, $2, 'congregacao', 'Congregação sem CNPJ', $3) returning id",
    [c.A.organizacaoId, c.A.I1, c.A.S1],
  );

  receitaA = await inserirComo(
    c.A.admin,
    "insert into public.categorias_financeiras (organizacao_id, tipo, nome) values ($1, 'receita', 'Dízimos') returning id",
    [c.A.organizacaoId],
  );
  despesaA = await inserirComo(
    c.A.admin,
    "insert into public.categorias_financeiras (organizacao_id, tipo, nome) values ($1, 'despesa', 'Energia elétrica') returning id",
    [c.A.organizacaoId],
  );
  caixaA = await inserirComo(
    c.A.admin,
    `insert into public.contas_financeiras (organizacao_id, pessoa_juridica_id, nome, tipo, saldo_inicial, data_saldo_inicial)
     values ($1, $2, 'Caixa da Sede 1', 'caixa', 100.00, '2026-01-01') returning id`,
    [c.A.organizacaoId, c.A.cnpjA],
  );
  bancoA2 = await inserirComo(
    c.A.admin,
    `insert into public.contas_financeiras (organizacao_id, pessoa_juridica_id, nome, tipo, data_saldo_inicial)
     values ($1, $2, 'Banco da Sede 2', 'conta_corrente', '2026-01-01') returning id`,
    [c.A.organizacaoId, c.A.cnpjA2],
  );

  lancS1 = await lancar(c.A.financeiro, c.A.S1, caixaA, receitaA, "receita", "2026-01-10", "250.10");
  lancF1 = await lancar(c.A.responsavel, c.A.F1, caixaA, receitaA, "receita", "2026-01-12", "40.00");
  lancS2 = await lancar(c.A.admin, c.A.S2, bancoA2, despesaA, "despesa", "2026-01-15", "89.90");
});

describe("categorias e contas", () => {
  it("financeiro (edição) não cria categoria; admin da igreja (administração) cria", async () => {
    const sql = "insert into public.categorias_financeiras (organizacao_id, tipo, nome) values ($1, 'receita', 'Ofertas')";
    expect(await erroAo(c.A.financeiro, sql, [c.A.organizacaoId])).toMatch(/row-level security/);
    expect(await erroAo(c.A.adminIgreja, sql, [c.A.organizacaoId])).toBeNull();
  });

  it("admin da igreja cria conta no CNPJ das suas unidades, mas não no CNPJ de outra igreja", async () => {
    const sql = `insert into public.contas_financeiras (organizacao_id, pessoa_juridica_id, nome, tipo, data_saldo_inicial)
                 values ($1, $2, 'Nova conta', 'caixa', '2026-01-01')`;
    expect(await erroAo(c.A.adminIgreja, sql, [c.A.organizacaoId, c.A.cnpjA])).toBeNull();
    expect(await erroAo(c.A.adminIgreja, sql, [c.A.organizacaoId, c.A.cnpjA2])).toMatch(/row-level security/);
    expect(await erroAo(c.A.financeiro, sql, [c.A.organizacaoId, c.A.cnpjA])).toMatch(/row-level security/);
  });

  it("cada perfil vê só as contas dos CNPJs das suas unidades", async () => {
    expect(await idsVisiveis(c.A.financeiro, "contas_financeiras")).toEqual([caixaA]);
    expect(await idsVisiveis(c.A.responsavel, "contas_financeiras")).toEqual([caixaA]);
    expect(await idsVisiveis(c.A.consulta, "contas_financeiras")).toEqual([bancoA2]);
    expect(await idsVisiveis(c.A.admin, "contas_financeiras")).toEqual([caixaA, bancoA2].sort());
  });

  it("outra organização não vê categorias nem contas de A", async () => {
    expect(await idsVisiveis(c.B.admin, "categorias_financeiras")).toEqual([]);
    expect(await idsVisiveis(c.B.admin, "contas_financeiras")).toEqual([]);
  });

  it("conta não muda de CNPJ (coluna sem privilégio)", async () => {
    const erro = await erroAo(c.A.admin, "update public.contas_financeiras set pessoa_juridica_id = $1 where id = $2", [c.A.cnpjA2, caixaA]);
    expect(erro).toMatch(/permission denied/);
  });
});

describe("lançamentos: quem vê e quem lança", () => {
  it("cada perfil vê só os lançamentos das unidades a que tem acesso", async () => {
    expect(await idsVisiveis(c.A.financeiro, "lancamentos")).toEqual([lancS1]);
    expect(await idsVisiveis(c.A.responsavel, "lancamentos")).toEqual([lancF1]);
    expect(await idsVisiveis(c.A.adminIgreja, "lancamentos")).toEqual([lancS1, lancF1].sort());
    expect(await idsVisiveis(c.A.consulta, "lancamentos")).toEqual([lancS2]);
    expect(await idsVisiveis(c.A.admin, "lancamentos")).toEqual([lancS1, lancF1, lancS2].sort());
  });

  it("outra organização, a plataforma e quem não tem vínculo não veem nada", async () => {
    expect(await idsVisiveis(c.B.admin, "lancamentos")).toEqual([]);
    expect(await idsVisiveis(c.plataforma, "lancamentos")).toEqual([]);
    expect(await idsVisiveis(c.semVinculo, "lancamentos")).toEqual([]);
  });

  it("consulta não lança; financeiro não lança em unidade sem acesso", async () => {
    const sql = `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
                 values ($1, $2, $3, $4, 'despesa', '2026-02-01', 'Tentativa', 10)`;
    expect(await erroAo(c.A.consulta, sql, [c.A.organizacaoId, c.A.S2, bancoA2, despesaA])).toMatch(/row-level security/);
    expect(await erroAo(c.A.financeiro, sql, [c.A.organizacaoId, c.A.F1, caixaA, despesaA])).toMatch(/row-level security/);
  });

  it("admin de B não lança na organização A", async () => {
    const sql = `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
                 values ($1, $2, $3, $4, 'receita', '2026-02-01', 'Invasão', 10)`;
    expect(await erroAo(c.B.admin, sql, [c.A.organizacaoId, c.A.S1, caixaA, receitaA])).toMatch(/row-level security/);
  });

  it("consulta não altera lançamento que vê", async () => {
    const linhas = await comoUsuario(db, c.A.consulta, (tx) =>
      tx.query("update public.lancamentos set descricao = 'Alterado' where id = $1 returning id", [lancS2]),
    );
    expect(linhas.rows).toEqual([]);
  });
});

describe("lançamentos: regras do livro caixa", () => {
  const inserir = `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
                   values ($1, $2, $3, $4, $5, $6, 'Teste de regra', $7)`;

  it("o CNPJ do lançamento vem da unidade", async () => {
    const { pessoa_juridica_id } = await umaLinha<{ pessoa_juridica_id: string }>(
      db, c.A.admin, "select pessoa_juridica_id from public.lancamentos where id = $1", [lancF1],
    );
    expect(pessoa_juridica_id).toBe(c.A.cnpjA);
  });

  it("recusa conta de outro CNPJ", async () => {
    const erro = await erroAo(c.A.admin, inserir, [c.A.organizacaoId, c.A.S1, bancoA2, receitaA, "receita", "2026-02-01", "10"]);
    expect(erro).toMatch(/CNPJ responsável/);
  });

  it("recusa categoria de outro tipo", async () => {
    const erro = await erroAo(c.A.admin, inserir, [c.A.organizacaoId, c.A.S1, caixaA, despesaA, "receita", "2026-02-01", "10"]);
    expect(erro).toMatch(/tipo do lançamento/);
  });

  it("recusa unidade sem CNPJ responsável", async () => {
    const erro = await erroAo(c.A.admin, inserir, [c.A.organizacaoId, semCnpj, caixaA, receitaA, "receita", "2026-02-01", "10"]);
    expect(erro).toMatch(/não tem CNPJ responsável/);
  });

  it("recusa data anterior ao saldo inicial da conta e valor zero ou negativo", async () => {
    expect(await erroAo(c.A.admin, inserir, [c.A.organizacaoId, c.A.S1, caixaA, receitaA, "receita", "2025-12-31", "10"])).toMatch(
      /anterior ao saldo inicial/,
    );
    expect(await erroAo(c.A.admin, inserir, [c.A.organizacaoId, c.A.S1, caixaA, receitaA, "receita", "2026-02-01", "0"])).toMatch(
      /check constraint/,
    );
    expect(await erroAo(c.A.admin, inserir, [c.A.organizacaoId, c.A.S1, caixaA, receitaA, "receita", "2026-02-01", "-5"])).toMatch(
      /check constraint/,
    );
  });

  it("não aceita o CNPJ informado pelo usuário (coluna sem privilégio)", async () => {
    const erro = await erroAo(
      c.A.admin,
      `insert into public.lancamentos (organizacao_id, unidade_id, pessoa_juridica_id, conta_id, categoria_id, tipo, data, descricao, valor)
       values ($1, $2, $3, $4, $5, 'receita', '2026-02-01', 'Teste', 10)`,
      [c.A.organizacaoId, c.A.S1, c.A.cnpjA2, caixaA, receitaA],
    );
    expect(erro).toMatch(/permission denied/);
  });

  it("cancelar exige motivo, não muda o resto e trava o lançamento", async () => {
    expect(await erroAo(c.A.financeiro, "update public.lancamentos set situacao = 'cancelado' where id = $1", [lancS1])).toMatch(
      /check constraint/,
    );
    expect(
      await erroAo(
        c.A.financeiro,
        "update public.lancamentos set situacao = 'cancelado', motivo_cancelamento = 'Lançado em duplicidade', valor = 1 where id = $1",
        [lancS1],
      ),
    ).toMatch(/demais dados/);

    await simularComo(db, c.A.financeiro, async (tx) => {
      const { rows } = await tx.query<{ cancelado_por: string }>(
        "update public.lancamentos set situacao = 'cancelado', motivo_cancelamento = 'Lançado em duplicidade' where id = $1 returning cancelado_por",
        [lancS1],
      );
      expect(rows[0].cancelado_por).toBe(c.A.financeiro);
      await expect(tx.query("update public.lancamentos set descricao = 'Depois' where id = $1", [lancS1])).rejects.toThrow(/cancelado/);
    });
  });

  it("nenhum lançamento é excluído", async () => {
    expect(await erroAo(c.A.admin, "delete from public.lancamentos where id = $1", [lancS1])).toMatch(/permission denied/);
    const erro = await db
      .query("delete from public.lancamentos where id = $1", [lancS1])
      .then(() => null)
      .catch((e: Error) => e.message);
    expect(erro).toMatch(/não podem ser excluídos/);
  });

  it("toda inclusão de lançamento vai para a auditoria", async () => {
    const { rows } = await db.query("select 1 from public.auditoria where tabela = 'lancamentos' and registro_id = $1 and operacao = 'INSERT'", [
      lancS2,
    ]);
    expect(rows.length).toBe(1);
  });
});

describe("fechamento mensal", () => {
  const fechar = "insert into public.fechamentos_mensais (organizacao_id, pessoa_juridica_id, competencia) values ($1, $2, $3) returning id";

  it("financeiro (edição) não fecha; admin da igreja fecha só o CNPJ das suas unidades", async () => {
    expect(await erroAo(c.A.financeiro, fechar, [c.A.organizacaoId, c.A.cnpjA, "2026-01-01"])).toMatch(/row-level security/);
    expect(await erroAo(c.A.adminIgreja, fechar, [c.A.organizacaoId, c.A.cnpjA2, "2026-01-01"])).toMatch(/row-level security/);
    expect(await erroAo(c.A.adminIgreja, fechar, [c.A.organizacaoId, c.A.cnpjA, "2026-01-01"])).toBeNull();
  });

  it("não fecha mês futuro nem dia que não seja o primeiro", async () => {
    expect(await erroAo(c.A.admin, fechar, [c.A.organizacaoId, c.A.cnpjA, "2099-01-01"])).toMatch(/ainda não começou/);
    expect(await erroAo(c.A.admin, fechar, [c.A.organizacaoId, c.A.cnpjA, "2026-01-15"])).toMatch(/check constraint/);
  });

  it("mês fechado não aceita inclusão, alteração, cancelamento nem comprovante; reabrir só o admin da organização", async () => {
    await simularComo(db, c.A.adminIgreja, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(fechar, [c.A.organizacaoId, c.A.cnpjA, "2026-01-01"]);
      const fechamento = rows[0].id;

      await tx.query("savepoint s");
      await expect(
        tx.query(
          `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
           values ($1, $2, $3, $4, 'receita', '2026-01-20', 'No mês fechado', 10)`,
          [c.A.organizacaoId, c.A.S1, caixaA, receitaA],
        ),
      ).rejects.toThrow(/fechado/);
      await tx.query("rollback to savepoint s");
      await expect(tx.query("update public.lancamentos set descricao = 'Alterado' where id = $1", [lancS1])).rejects.toThrow(/fechado/);
      await tx.query("rollback to savepoint s");
      await expect(
        tx.query("update public.lancamentos set situacao = 'cancelado', motivo_cancelamento = 'Motivo qualquer' where id = $1", [lancS1]),
      ).rejects.toThrow(/fechado/);
      await tx.query("rollback to savepoint s");
      // Trazer um lançamento de outro mês para dentro do mês fechado também não.
      const outro = await tx.query<{ id: string }>(
        `insert into public.lancamentos (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor)
         values ($1, $2, $3, $4, 'receita', '2026-02-03', 'Fevereiro', 10) returning id`,
        [c.A.organizacaoId, c.A.S1, caixaA, receitaA],
      );
      await tx.query("savepoint s2");
      await expect(tx.query("update public.lancamentos set data = '2026-01-31' where id = $1", [outro.rows[0].id])).rejects.toThrow(/fechado/);
      await tx.query("rollback to savepoint s2");
      await expect(
        tx.query(
          `insert into public.lancamento_anexos (organizacao_id, lancamento_id, caminho, nome_arquivo, tipo_mime, tamanho)
           values ($1, $2, $3, 'recibo.pdf', 'application/pdf', 100)`,
          [c.A.organizacaoId, lancS1, `${c.A.organizacaoId}/${lancS1}/recibo.pdf`],
        ),
      ).rejects.toThrow();
      await tx.query("rollback to savepoint s2");

      // Admin da igreja não reabre; e o mês segue fechado.
      await expect(tx.query("select public.reabrir_fechamento($1, 'Correção de valor')", [fechamento])).rejects.toThrow(/sem permissão/);
    });
  });

  it("admin da organização reabre com motivo e o lançamento volta a ser editável", async () => {
    const fechamento = await inserirComo(c.A.admin, fechar, [c.A.organizacaoId, c.A.cnpjA2, "2026-01-01"]);
    expect(await erroAo(c.A.admin, "update public.lancamentos set descricao = 'Alterado' where id = $1", [lancS2])).toMatch(/fechado/);
    expect(await erroAo(c.A.admin, "select public.reabrir_fechamento($1, 'abc')", [fechamento])).toMatch(/motivo/);
    await umaLinha(db, c.A.admin, "select public.reabrir_fechamento($1, 'Faltou lançar uma conta de energia') as ok", [fechamento]);
    expect(await erroAo(c.A.admin, "update public.lancamentos set descricao = 'Alterado' where id = $1", [lancS2])).toBeNull();
    const { situacao } = await umaLinha<{ situacao: string }>(db, c.A.consulta, "select situacao from public.fechamentos_mensais where id = $1", [
      fechamento,
    ]);
    expect(situacao).toBe("reaberto");
  });

  it("saldo inicial não muda se houver mês fechado a partir dele", async () => {
    await simularComo(db, c.A.admin, async (tx) => {
      await tx.query(fechar, [c.A.organizacaoId, c.A.cnpjA, "2026-03-01"]);
      await expect(tx.query("update public.contas_financeiras set saldo_inicial = 500 where id = $1", [caixaA])).rejects.toThrow(/mês fechado/);
    });
  });
});

describe("comprovantes no Storage", () => {
  const enviar = "insert into storage.objects (bucket_id, name) values ('comprovantes', $1)";
  const caminho = (lancamento: string, organizacao = c.A.organizacaoId) => `${organizacao}/${lancamento}/recibo.pdf`;

  it("bucket é privado", async () => {
    const { rows } = await db.query<{ public: boolean }>("select public from storage.buckets where id = 'comprovantes'");
    expect(rows[0].public).toBe(false);
  });

  const registrarPendente = (tx: { query: (sql: string, p?: unknown[]) => Promise<unknown> }, lancamento: string, nome: string, tamanho = 1000) =>
    tx.query(
      `insert into public.lancamento_anexos (organizacao_id, lancamento_id, caminho, nome_arquivo, tipo_mime, tamanho)
       values ($1, $2, $3, $4, 'application/pdf', $5)`,
      [c.A.organizacaoId, lancamento, `${c.A.organizacaoId}/${lancamento}/${nome}`, nome, tamanho],
    );

  it("quem edita o financeiro da unidade envia, e só para comprovante registrado como pendente", async () => {
    // Sem o registro pendente, nem quem edita consegue enviar.
    expect(await erroAo(c.A.financeiro, enviar, [caminho(lancS1)])).toMatch(/row-level security/);
    await simularComo(db, c.A.financeiro, async (tx) => {
      await registrarPendente(tx, lancS1, "recibo.pdf");
      await tx.query(enviar, [caminho(lancS1)]);
    });
    expect(await erroAo(c.A.financeiro, enviar, [caminho(lancF1)])).toMatch(/row-level security/);
    expect(await erroAo(c.A.consulta, enviar, [caminho(lancS2)])).toMatch(/row-level security/);
    expect(await erroAo(c.B.admin, enviar, [caminho(lancS1)])).toMatch(/row-level security/);
  });

  it("caminho com organização trocada ou fora do padrão é recusado", async () => {
    expect(await erroAo(c.A.admin, enviar, [caminho(lancS1, c.B.organizacaoId)])).toMatch(/row-level security/);
    expect(await erroAo(c.A.admin, enviar, [`${c.A.organizacaoId}/nao-e-uuid/recibo.pdf`])).toMatch(/row-level security/);
  });

  it("leitura do arquivo segue o acesso ao lançamento", async () => {
    await db.query("insert into storage.objects (bucket_id, name) values ('comprovantes', $1)", [caminho(lancS1)]);
    const ve = async (usuario: string) =>
      (await consultar(db, usuario, "select name from storage.objects where bucket_id = 'comprovantes'")).length;
    expect(await ve(c.A.financeiro)).toBe(1);
    expect(await ve(c.A.adminIgreja)).toBe(1);
    expect(await ve(c.A.responsavel)).toBe(0);
    expect(await ve(c.A.consulta)).toBe(0);
    expect(await ve(c.B.admin)).toBe(0);
  });

  it("comprovante pendente só fica ativo com o objeto enviado com o mesmo tamanho e tipo", async () => {
    await simularComo(db, c.A.financeiro, async (tx) => {
      await registrarPendente(tx, lancS1, "conferido.pdf", 2048);
      const nome = `${c.A.organizacaoId}/${lancS1}/conferido.pdf`;
      const ativar = "update public.lancamento_anexos set situacao = 'ativo' where caminho = $1";
      await tx.query("savepoint s");
      await expect(tx.query(ativar, [nome])).rejects.toThrow(/não chegou/);
      await tx.query("rollback to savepoint s");
      await tx.query("insert into storage.objects (bucket_id, name, metadata) values ('comprovantes', $1, '{\"size\": 2048, \"mimetype\": \"application/pdf\"}')", [nome]);
      await tx.query(ativar, [nome]);
      const { rows } = await tx.query<{ situacao: string }>("select situacao from public.lancamento_anexos where caminho = $1", [nome]);
      expect(rows[0].situacao).toBe("ativo");
    });
  });

  it("registro do comprovante: só marca como removido; caminho precisa ser do lançamento", async () => {
    await simularComo(db, c.A.financeiro, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.lancamento_anexos (organizacao_id, lancamento_id, caminho, nome_arquivo, tipo_mime, tamanho)
         values ($1, $2, $3, 'recibo.pdf', 'application/pdf', 1000) returning id`,
        [c.A.organizacaoId, lancS1, caminho(lancS1)],
      );
      await tx.query("savepoint s");
      await expect(tx.query("update public.lancamento_anexos set nome_arquivo = 'x.pdf' where id = $1", [rows[0].id])).rejects.toThrow(
        /permission denied/,
      );
      await tx.query("rollback to savepoint s");
      await tx.query("update public.lancamento_anexos set situacao = 'removido' where id = $1", [rows[0].id]);
      await expect(
        tx.query(
          `insert into public.lancamento_anexos (organizacao_id, lancamento_id, caminho, nome_arquivo, tipo_mime, tamanho)
           values ($1, $2, $3, 'x.pdf', 'application/pdf', 10)`,
          [c.A.organizacaoId, lancS1, caminho(lancF1)],
        ),
      ).rejects.toThrow(/check constraint/);
    });
  });
});

describe("resumo e saldos (com a permissão de quem consulta)", () => {
  type Linha = { unidade_id: string; tipo: string; total: string };

  it("resumo traz só as unidades visíveis, com valores exatos", async () => {
    const doFinanceiro = await consultar<Linha>(db, c.A.financeiro, "select * from public.resumo_financeiro($1, '2026-01-01', '2026-01-31')", [
      c.A.organizacaoId,
    ]);
    expect(doFinanceiro.map((l) => [l.unidade_id, l.tipo, l.total])).toEqual([[c.A.S1, "receita", "250.10"]]);

    const doAdmin = await consultar<Linha>(db, c.A.admin, "select * from public.resumo_financeiro($1, '2026-01-01', '2026-01-31')", [
      c.A.organizacaoId,
    ]);
    expect(doAdmin.length).toBe(3);
    expect(await consultar(db, c.B.admin, "select * from public.resumo_financeiro($1, '2026-01-01', '2026-12-31')", [c.A.organizacaoId])).toEqual(
      [],
    );
  });

  it("saldo da conta: inicial + receitas - despesas", async () => {
    const saldos = await consultar<{ conta_id: string; saldo: string }>(db, c.A.admin, "select * from public.saldos_contas($1, '2026-12-31')", [
      c.A.organizacaoId,
    ]);
    const porConta = Object.fromEntries(saldos.map((s) => [s.conta_id, s.saldo]));
    expect(porConta[caixaA]).toBe("390.10"); // 100,00 + 250,10 + 40,00
    expect(porConta[bancoA2]).toBe("-89.90");
  });

  it("CNPJs com administração do financeiro: admin da igreja só o das suas unidades", async () => {
    const sql = "select pessoa_juridica_id from public.meus_cnpjs_com_nivel($1, 'financeiro', 3)";
    expect((await consultar<{ pessoa_juridica_id: string }>(db, c.A.adminIgreja, sql, [c.A.organizacaoId])).map((l) => l.pessoa_juridica_id)).toEqual([
      c.A.cnpjA,
    ]);
    expect(await consultar(db, c.A.financeiro, sql, [c.A.organizacaoId])).toEqual([]);
    expect((await consultar(db, c.A.admin, sql, [c.A.organizacaoId])).length).toBe(2);
  });

  it("anon não executa as funções do financeiro", async () => {
    const erro = await comoUsuario(db, null, (tx) => tx.query("select * from public.saldos_contas($1, '2026-12-31')", [c.A.organizacaoId]))
      .then(() => null)
      .catch((e: Error) => e.message);
    expect(erro).toMatch(/permission denied/);
  });
});
