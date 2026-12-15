import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, consultar, criarBancoComMigrations, simularComo, umaLinha } from "../db/banco-de-teste";
import { cnpjDeExemplo, montarCenario, type Cenario } from "../db/cenario";

/**
 * Isolamento entre organizações e entre unidades, perfis de acesso e
 * administrador da plataforma — tudo passando pela RLS real das migrations.
 */
let db: PGlite;
let c: Cenario;

beforeAll(async () => {
  db = await criarBancoComMigrations();
  c = await montarCenario(db);
});

const ids = async (usuario: string, tabela: string) =>
  (await consultar<{ id: string }>(db, usuario, `select id from public.${tabela}`)).map((l) => l.id).sort();

describe("isolamento entre organizações", () => {
  const tabelas = ["organizacoes", "denominacoes", "pessoas_juridicas", "igrejas", "unidades", "organizacao_usuarios", "acessos_usuario", "convites"];

  it.each(tabelas)("admin da organização B não vê nenhum registro de A em %s", async (tabela) => {
    const deA = await consultar<{ id: string }>(
      db,
      c.B.admin,
      tabela === "organizacoes"
        ? "select id from public.organizacoes where id = $1"
        : `select id from public.${tabela} where organizacao_id = $1`,
      [c.A.organizacaoId],
    );
    expect(deA).toEqual([]);
  });

  it("admin de B não vê perfis nem auditoria de A", async () => {
    const perfis = await consultar(db, c.B.admin, "select id from public.perfis where id = any($1::uuid[])", [
      [c.A.admin, c.A.financeiro],
    ]);
    expect(perfis).toEqual([]);
    const auditoria = await consultar(db, c.B.admin, "select id from public.auditoria where organizacao_id = $1", [
      c.A.organizacaoId,
    ]);
    expect(auditoria).toEqual([]);
  });

  it("admin de B não consegue inserir em A", async () => {
    await expect(
      comoUsuario(db, c.B.admin, (tx) =>
        tx.query("insert into public.igrejas (organizacao_id, nome) values ($1, 'Invasora')", [c.A.organizacaoId]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("admin de B não consegue alterar registros de A (nenhuma linha afetada)", async () => {
    const r = await simularComo(db, c.B.admin, (tx) =>
      tx.query("update public.igrejas set nome = 'Alterada' where id = $1", [c.A.I1]),
    );
    expect(r.affectedRows).toBe(0);
  });

  it("relacionamentos não atravessam organizações (chave estrangeira composta)", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query(
          "insert into public.unidades (organizacao_id, igreja_id, tipo, nome) values ($1, $2, 'filial', 'Cruzada')",
          [c.A.organizacaoId, c.B.IB],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    // Mesmo sem RLS (privilégio total), a chave estrangeira composta barra.
    await expect(
      db.query("insert into public.unidades (organizacao_id, igreja_id, tipo, nome) values ($1, $2, 'filial', 'Cruzada')", [
        c.A.organizacaoId,
        c.B.IB,
      ]),
    ).rejects.toThrow(/foreign key/);
  });

  it("nenhum registro muda de organização", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("update public.igrejas set organizacao_id = $1 where id = $2", [c.B.organizacaoId, c.A.I1]),
      ),
    ).rejects.toThrow(/permission denied/);
    // Nem com privilégio total (gatilho de trava).
    await expect(
      db.query("update public.igrejas set organizacao_id = $1 where id = $2", [c.B.organizacaoId, c.A.I1]),
    ).rejects.toThrow(/entre organizações/);
  });

  it("registros da estrutura não são excluídos", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) => tx.query("delete from public.unidades where id = $1", [c.A.F1])),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query("delete from public.unidades where id = $1", [c.A.F1])).rejects.toThrow(/não podem ser excluídos/);
  });

  it("visitante sem login (anon) não lê nada", async () => {
    await expect(consultar(db, null, "select id from public.organizacoes")).rejects.toThrow(/permission denied/);
    await expect(consultar(db, null, "select public.minhas_permissoes($1)", [c.A.organizacaoId])).rejects.toThrow(
      /permission denied/,
    );
  });

  it("usuário sem vínculo não vê nenhuma organização", async () => {
    expect(await ids(c.semVinculo, "organizacoes")).toEqual([]);
    expect(await ids(c.semVinculo, "unidades")).toEqual([]);
  });
});

describe("isolamento entre unidades", () => {
  it("admin da organização vê todas as unidades de A", async () => {
    expect(await ids(c.A.admin, "unidades")).toEqual([c.A.S1, c.A.F1, c.A.S2].sort());
  });

  it("admin da igreja 1 vê só as unidades da igreja 1", async () => {
    expect(await ids(c.A.adminIgreja, "unidades")).toEqual([c.A.S1, c.A.F1].sort());
    expect(await ids(c.A.adminIgreja, "igrejas")).toEqual([c.A.I1]);
  });

  it("responsável pela filial vê só a própria unidade e a igreja dela", async () => {
    expect(await ids(c.A.responsavel, "unidades")).toEqual([c.A.F1]);
    expect(await ids(c.A.responsavel, "igrejas")).toEqual([c.A.I1]);
    expect(await ids(c.A.responsavel, "pessoas_juridicas")).toEqual([]);
  });

  it("financeiro da sede 1 vê só o CNPJ ligado à sede 1", async () => {
    expect(await ids(c.A.financeiro, "unidades")).toEqual([c.A.S1]);
    expect(await ids(c.A.financeiro, "pessoas_juridicas")).toEqual([c.A.cnpjA]);
  });

  it("consulta vê a sede 2 mas não altera", async () => {
    expect(await ids(c.A.consulta, "unidades")).toEqual([c.A.S2]);
    const r = await simularComo(db, c.A.consulta, (tx) =>
      tx.query("update public.unidades set nome = 'Nova' where id = $1", [c.A.S2]),
    );
    expect(r.affectedRows).toBe(0);
  });

  it("admin da igreja 1 edita e cria unidades na igreja 1, mas não na igreja 2", async () => {
    const editar = await simularComo(db, c.A.adminIgreja, (tx) =>
      tx.query("update public.unidades set nome = 'Filial Renomeada' where id = $1", [c.A.F1]),
    );
    expect(editar.affectedRows).toBe(1);
    const naOutra = await simularComo(db, c.A.adminIgreja, (tx) =>
      tx.query("update public.unidades set nome = 'Invasão' where id = $1", [c.A.S2]),
    );
    expect(naOutra.affectedRows).toBe(0);

    await simularComo(db, c.A.adminIgreja, (tx) =>
      tx.query(
        "insert into public.unidades (organizacao_id, igreja_id, tipo, nome, unidade_superior_id) values ($1, $2, 'congregacao', 'Congregação X', $3)",
        [c.A.organizacaoId, c.A.I1, c.A.F1],
      ),
    );
    await expect(
      comoUsuario(db, c.A.adminIgreja, (tx) =>
        tx.query("insert into public.unidades (organizacao_id, igreja_id, tipo, nome) values ($1, $2, 'filial', 'Y')", [
          c.A.organizacaoId,
          c.A.I2,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("só o admin da organização cria igrejas, denominações e CNPJs", async () => {
    for (const sql of [
      "insert into public.igrejas (organizacao_id, nome) values ($1, 'Nova Igreja')",
      "insert into public.denominacoes (organizacao_id, nome) values ($1, 'Nova Denominação')",
    ]) {
      await expect(comoUsuario(db, c.A.adminIgreja, (tx) => tx.query(sql, [c.A.organizacaoId]))).rejects.toThrow(
        /row-level security/,
      );
    }
    await expect(
      comoUsuario(db, c.A.adminIgreja, (tx) =>
        tx.query("insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, $2, 'X')", [
          c.A.organizacaoId,
          cnpjDeExemplo("777888990001"),
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("vínculos: admin da igreja vê só quem tem acesso na igreja dele; os demais veem só o próprio", async () => {
    const visiveis = (await consultar<{ usuario_id: string }>(db, c.A.adminIgreja, "select usuario_id from public.organizacao_usuarios"))
      .map((l) => l.usuario_id)
      .sort();
    expect(visiveis).toEqual([c.A.adminIgreja, c.A.responsavel, c.A.financeiro].sort());

    const doResponsavel = await consultar<{ usuario_id: string }>(db, c.A.responsavel, "select usuario_id from public.organizacao_usuarios");
    expect(doResponsavel.map((l) => l.usuario_id)).toEqual([c.A.responsavel]);
  });
});

describe("permissões por módulo", () => {
  const permissoes = async (usuario: string) =>
    Object.fromEntries(
      (
        await consultar<{ modulo: string; nivel: number }>(db, usuario, "select modulo, nivel from public.minhas_permissoes($1)", [
          c.A.organizacaoId,
        ])
      ).map((l) => [l.modulo, l.nivel]),
    );

  it("seguem a matriz padrão de cada papel", async () => {
    expect(await permissoes(c.A.admin)).toMatchObject({ organizacional: 3, usuarios: 3, auditoria: 3 });
    expect(await permissoes(c.A.adminIgreja)).toMatchObject({ organizacional: 2, usuarios: 3, auditoria: 1 });
    expect(await permissoes(c.A.financeiro)).toMatchObject({ financeiro: 2, membros: 0, usuarios: 0 });
    expect(await permissoes(c.A.consulta)).toMatchObject({ organizacional: 1, financeiro: 1, usuarios: 0 });
    expect(await permissoes(c.B.admin)).toMatchObject({ organizacional: 0, usuarios: 0 });
  });

  it("ajuste individual vale só nas unidades com acesso", async () => {
    await comoUsuario(db, c.A.admin, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "select id from public.organizacao_usuarios where usuario_id = $1",
        [c.A.consulta],
      );
      await tx.query(
        "insert into public.permissoes_individuais (organizacao_id, vinculo_id, modulo, nivel) values ($1, $2, 'organizacional', 2)",
        [c.A.organizacaoId, rows[0].id],
      );
    });

    const editar = await simularComo(db, c.A.consulta, (tx) =>
      tx.query("update public.unidades set telefone = '1133334444' where id = $1", [c.A.S2]),
    );
    expect(editar.affectedRows).toBe(1);
    const nivelS1 = await umaLinha<{ nivel: number }>(db, c.A.consulta, "select eclesia.nivel_permissao($1, 'organizacional') as nivel", [
      c.A.S1,
    ]);
    expect(nivelS1.nivel).toBe(0);

    await comoUsuario(db, c.A.admin, (tx) =>
      tx.query("delete from public.permissoes_individuais where organizacao_id = $1", [c.A.organizacaoId]),
    );
  });

  it("só o admin da organização define ajustes individuais", async () => {
    await expect(
      comoUsuario(db, c.A.adminIgreja, async (tx) => {
        const { rows } = await tx.query<{ id: string }>("select id from public.organizacao_usuarios where usuario_id = $1", [
          c.A.financeiro,
        ]);
        await tx.query(
          "insert into public.permissoes_individuais (organizacao_id, vinculo_id, modulo, nivel) values ($1, $2, 'usuarios', 3)",
          [c.A.organizacaoId, rows[0].id],
        );
      }),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("hierarquia de acessos", () => {
  it("admin da igreja convida papéis abaixo do seu, só para a igreja dele", async () => {
    const token = await simularComo(db, c.A.adminIgreja, async (tx) =>
      (
        await tx.query<{ t: string }>("select public.criar_convite($1, 'secretaria@exemplo.test', 'secretaria', $2::uuid[], '{}') as t", [
          c.A.organizacaoId,
          [c.A.I1],
        ])
      ).rows[0].t,
    );
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    const tentativas: [string, string[]][] = [
      ["admin_igreja", [c.A.I1]],
      ["admin_organizacao", []],
      ["secretaria", [c.A.I2]],
    ];
    for (const [papel, igrejas] of tentativas) {
      await expect(
        comoUsuario(db, c.A.adminIgreja, (tx) =>
          tx.query("select public.criar_convite($1, 'x@exemplo.test', $2, $3::uuid[], '{}')", [c.A.organizacaoId, papel, igrejas]),
        ),
      ).rejects.toThrow();
    }
  });

  it("admin da igreja concede acesso na igreja dele, mas não em outra nem papel superior", async () => {
    const vinculoConsulta = (
      await umaLinha<{ id: string }>(db, c.A.admin, "select id from public.organizacao_usuarios where usuario_id = $1", [c.A.consulta])
    ).id;
    await simularComo(db, c.A.adminIgreja, (tx) =>
      tx.query("insert into public.acessos_usuario (organizacao_id, vinculo_id, unidade_id) values ($1, $2, $3)", [
        c.A.organizacaoId,
        vinculoConsulta,
        c.A.F1,
      ]),
    );
    for (const [coluna, alvo, papel] of [
      ["unidade_id", c.A.S2, null],
      ["unidade_id", c.A.F1, "admin_igreja"],
    ] as const) {
      await expect(
        comoUsuario(db, c.A.adminIgreja, (tx) =>
          tx.query(`insert into public.acessos_usuario (organizacao_id, vinculo_id, ${coluna}, papel) values ($1, $2, $3, $4)`, [
            c.A.organizacaoId,
            vinculoConsulta,
            alvo,
            papel,
          ]),
        ),
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("a organização nunca fica sem administrador ativo", async () => {
    const vinculo = (
      await umaLinha<{ id: string }>(db, c.A.admin, "select id from public.organizacao_usuarios where usuario_id = $1", [c.A.admin])
    ).id;
    await expect(
      comoUsuario(db, c.A.admin, (tx) => tx.query("select public.alterar_vinculo($1, 'consulta', 'ativo')", [vinculo])),
    ).rejects.toThrow(/pelo menos um administrador/);
  });

  it("vínculo suspenso perde o acesso na hora", async () => {
    const vinculo = (
      await umaLinha<{ id: string }>(db, c.A.admin, "select id from public.organizacao_usuarios where usuario_id = $1", [c.A.financeiro])
    ).id;
    await comoUsuario(db, c.A.admin, (tx) => tx.query("select public.alterar_vinculo($1, 'financeiro', 'suspenso')", [vinculo]));
    expect(await ids(c.A.financeiro, "unidades")).toEqual([]);
    await comoUsuario(db, c.A.admin, (tx) => tx.query("select public.alterar_vinculo($1, 'financeiro', 'ativo')", [vinculo]));
    expect(await ids(c.A.financeiro, "unidades")).toEqual([c.A.S1]);
  });
});

describe("administrador da plataforma", () => {
  it("vê só o cadastro básico das organizações, sem dados internos", async () => {
    expect(await ids(c.plataforma, "organizacoes")).toEqual([c.A.organizacaoId, c.B.organizacaoId].sort());
    for (const tabela of ["denominacoes", "pessoas_juridicas", "igrejas", "unidades", "organizacao_usuarios", "acessos_usuario"]) {
      expect(await ids(c.plataforma, tabela)).toEqual([]);
    }
    expect(await consultar(db, c.plataforma, "select id from public.auditoria")).toEqual([]);
  });

  it("outros usuários não criam organizações nem alteram a situação delas", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) => tx.query("select public.criar_organizacao('Nova', 'denominacao', 'x@exemplo.test')")),
    ).rejects.toThrow(/administrador da plataforma/);
    await expect(
      comoUsuario(db, c.A.admin, (tx) => tx.query("select public.alterar_situacao_organizacao($1, 'suspensa')", [c.B.organizacaoId])),
    ).rejects.toThrow(/administrador da plataforma/);
  });

  it("organização suspensa fica inacessível para os próprios usuários", async () => {
    await comoUsuario(db, c.plataforma, (tx) =>
      tx.query("select public.alterar_situacao_organizacao($1, 'suspensa')", [c.B.organizacaoId]),
    );
    expect(await ids(c.B.admin, "unidades")).toEqual([]);
    await comoUsuario(db, c.plataforma, (tx) =>
      tx.query("select public.alterar_situacao_organizacao($1, 'ativa')", [c.B.organizacaoId]),
    );
    expect(await ids(c.B.admin, "unidades")).toEqual([c.B.SB]);
  });
});

describe("convites", () => {
  it("só pode ser aceito pelo e-mail convidado, uma única vez e dentro da validade", async () => {
    const { token } = await umaLinha<{ token: string }>(
      db,
      c.A.admin,
      "select public.criar_convite($1, 'sem-vinculo@exemplo.test', 'consulta', '{}', $2::uuid[]) as token",
      [c.A.organizacaoId, [c.A.S2]],
    );

    await expect(comoUsuario(db, c.B.admin, (tx) => tx.query("select public.aceitar_convite($1)", [token]))).rejects.toThrow(
      /outro e-mail/,
    );
    await expect(comoUsuario(db, c.semVinculo, (tx) => tx.query("select public.aceitar_convite('token-errado')"))).rejects.toThrow(
      /não encontrado/,
    );

    // Expirado
    await db.query("update public.convites set expira_em = now() - interval '1 minute' where email = 'sem-vinculo@exemplo.test'");
    await expect(comoUsuario(db, c.semVinculo, (tx) => tx.query("select public.aceitar_convite($1)", [token]))).rejects.toThrow(
      /não é mais válido/,
    );
    await db.query("update public.convites set expira_em = now() + interval '1 day' where email = 'sem-vinculo@exemplo.test'");

    const consulta = await umaLinha<{ c: { valido: boolean; email_confere: boolean } }>(
      db,
      c.semVinculo,
      "select public.consultar_convite($1) as c",
      [token],
    );
    expect(consulta.c).toMatchObject({ valido: true, email_confere: true });

    await comoUsuario(db, c.semVinculo, (tx) => tx.query("select public.aceitar_convite($1)", [token]));
    expect(await ids(c.semVinculo, "unidades")).toEqual([c.A.S2]);
    await expect(comoUsuario(db, c.semVinculo, (tx) => tx.query("select public.aceitar_convite($1)", [token]))).rejects.toThrow(
      /não é mais válido/,
    );
  });

  it("não convida quem já participa da organização", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("select public.criar_convite($1, 'financeiro@exemplo.test', 'consulta', '{}', $2::uuid[])", [c.A.organizacaoId, [c.A.S1]]),
      ),
    ).rejects.toThrow(/já participa/);
  });
});

describe("integridade e cadastros duplicados", () => {
  it("rejeita CNPJ inválido e CNPJ repetido na mesma organização", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, '11222333000100', 'X')", [
          c.A.organizacaoId,
        ]),
      ),
    ).rejects.toThrow(/check constraint/);
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, $2, 'Repetido')", [
          c.A.organizacaoId,
          cnpjDeExemplo("112223330001"),
        ]),
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("aceita CNPJ alfanumérico e identifica matriz e filial pela raiz", async () => {
    const linha = await simularComo(db, c.A.admin, async (tx) =>
      (
        await tx.query<{ raiz: string; matriz: boolean }>(
          "insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, '12ABC34501DE35', 'Alfanumérica') returning raiz, matriz",
          [c.A.organizacaoId],
        )
      ).rows[0],
    );
    expect(linha).toEqual({ raiz: "12ABC345", matriz: false });
  });

  it("uma igreja tem no máximo uma sede ativa e a hierarquia não forma ciclos", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("insert into public.unidades (organizacao_id, igreja_id, tipo, nome) values ($1, $2, 'sede', 'Outra sede')", [
          c.A.organizacaoId,
          c.A.I1,
        ]),
      ),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      comoUsuario(db, c.A.admin, (tx) => tx.query("update public.unidades set unidade_superior_id = $1 where id = $2", [c.A.F1, c.A.F1])),
    ).rejects.toThrow();
  });

  it("nomes repetidos (sem diferença de maiúsculas) são recusados", async () => {
    await expect(
      comoUsuario(db, c.A.admin, (tx) =>
        tx.query("insert into public.igrejas (organizacao_id, nome) values ($1, 'IGREJA EXEMPLO 1')", [c.A.organizacaoId]),
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("auditoria", () => {
  it("registra as operações com usuário, data e alterações, sem o token do convite", async () => {
    const linhas = await consultar<{ tabela: string; operacao: string; usuario_id: string; dados_novos: Record<string, unknown> }>(
      db,
      c.A.admin,
      "select tabela, operacao, usuario_id, dados_novos from public.auditoria where organizacao_id = $1",
      [c.A.organizacaoId],
    );
    const tabelas = new Set(linhas.map((l) => l.tabela));
    for (const t of ["organizacoes", "igrejas", "unidades", "convites", "organizacao_usuarios", "acessos_usuario"]) {
      expect(tabelas.has(t)).toBe(true);
    }
    const igreja = linhas.find((l) => l.tabela === "igrejas" && l.operacao === "INSERT");
    expect(igreja?.usuario_id).toBe(c.A.admin);
    for (const l of linhas.filter((l) => l.tabela === "convites")) expect(l.dados_novos).not.toHaveProperty("token_hash");
  });

  it("só o admin da organização lê a auditoria", async () => {
    expect(await consultar(db, c.A.adminIgreja, "select id from public.auditoria")).toEqual([]);
  });

  it("é imutável, até para quem tem privilégio total", async () => {
    await expect(db.query("delete from public.auditoria")).rejects.toThrow(/não podem ser alterados/);
    await expect(db.query("update public.auditoria set tabela = 'x'")).rejects.toThrow(/não podem ser alterados/);
  });
});
