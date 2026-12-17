import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { arquivosDeMigration, criarBancoComMigrations } from "../db/banco-de-teste";

/**
 * Conformidade de segurança das migrations: vale para toda tabela e função,
 * inclusive as que forem criadas nas próximas fases.
 */
let db: PGlite;

beforeAll(async () => {
  db = await criarBancoComMigrations();
});

describe("migrations", () => {
  it("têm nome versionado (AAAAMMDDHHMMSS_nome.sql) e ordem estável", () => {
    const arquivos = arquivosDeMigration();
    expect(arquivos.length).toBeGreaterThanOrEqual(6);
    for (const arquivo of arquivos) expect(arquivo).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    expect([...arquivos].sort()).toEqual(arquivos);
  });
});

describe("conformidade de segurança", () => {
  it("toda tabela do schema public tem RLS ligada", async () => {
    const { rows } = await db.query<{ tabela: string }>(`
      select c.relname as tabela from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(rows.map((r) => r.tabela)).toEqual([]);
  });

  it("anon não tem nenhum privilégio em tabelas", async () => {
    const { rows } = await db.query(`
      select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'`);
    expect(rows).toEqual([]);
  });

  it("anon só executa as funções públicas dos links (secretaria e batismo, que exigem o código do link)", async () => {
    const { rows } = await db.query<{ funcao: string }>(`
      select n.nspname || '.' || p.proname as funcao
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'eclesia') and p.prokind = 'f'
        and p.prorettype <> 'trigger'::regtype
        and has_function_privilege('anon', p.oid, 'EXECUTE')
      order by 1`);
    // Lista fechada: qualquer função nova aberta ao público precisa entrar aqui de propósito.
    expect(rows.map((r) => r.funcao)).toEqual([
      "public.consultar_link_cadastro",
      "public.enviar_inscricao_batismo",
      "public.enviar_solicitacao_cadastro",
    ]);
  });

  it("toda função security definer fixa o search_path", async () => {
    const { rows } = await db.query<{ funcao: string }>(`
      select n.nspname || '.' || p.proname as funcao
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'eclesia') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows.map((r) => r.funcao)).toEqual([]);
  });

  it("tabelas com organizacao_id que aceitam UPDATE têm a trava de organização", async () => {
    const { rows } = await db.query<{ tabela: string }>(`
      select distinct c.relname as tabela
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'organizacao_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind = 'r'
        and exists (
          select 1 from information_schema.column_privileges cp
          where cp.table_schema = 'public' and cp.table_name = c.relname
            and cp.grantee = 'authenticated' and cp.privilege_type = 'UPDATE')
        and not exists (
          select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
          where t.tgrelid = c.oid and p.proname = 'impedir_troca_de_organizacao')`);
    expect(rows.map((r) => r.tabela)).toEqual([]);
  });

  it("todo privilégio de escrita do usuário logado tem política correspondente", async () => {
    const { rows } = await db.query<{ tabela: string; privilegio: string }>(`
      select distinct cp.table_name as tabela, cp.privilege_type as privilegio
      from information_schema.column_privileges cp
      where cp.table_schema = 'public' and cp.grantee = 'authenticated'
        and cp.privilege_type in ('INSERT', 'UPDATE')
      union
      select distinct tp.table_name, tp.privilege_type
      from information_schema.table_privileges tp
      where tp.table_schema = 'public' and tp.grantee = 'authenticated' and tp.privilege_type = 'DELETE'`);
    const faltando: string[] = [];
    for (const { tabela, privilegio } of rows) {
      const politicas = await db.query(
        `select 1 from pg_policies where schemaname = 'public' and tablename = $1 and cmd in ($2, 'ALL')`,
        [tabela, privilegio],
      );
      if (politicas.rows.length === 0) faltando.push(`${tabela}: ${privilegio}`);
    }
    expect(faltando).toEqual([]);
  });

  it("o hash do token de convite não pode ser lido pela API", async () => {
    const { rows } = await db.query<{ pode: boolean }>(
      "select has_column_privilege('authenticated', 'public.convites', 'token_hash', 'SELECT') as pode",
    );
    expect(rows[0].pode).toBe(false);
  });

  it("valores financeiros futuros: nenhuma coluna usa ponto flutuante", async () => {
    const { rows } = await db.query(`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public' and data_type in ('real', 'double precision')`);
    expect(rows).toEqual([]);
  });
});
