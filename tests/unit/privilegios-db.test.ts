import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { criarBancoComMigrations } from "../db/banco-de-teste";

/**
 * O resultado das migrations não pode depender da configuração do projeto
 * Supabase ("liberar automaticamente" o que nasce no schema public).
 */
async function privilegios(db: PGlite): Promise<string[]> {
  const { rows } = await db.query<{ p: string }>(`
    select format('%s %s %s %s', c.relkind, c.relname, coalesce(r.rolname, 'public'), a.privilege_type) p
      from pg_class c cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
     where c.relnamespace = 'public'::regnamespace and a.grantee <> c.relowner
    union all
    select format('coluna %s.%s %s %s', c.relname, t.attname, coalesce(r.rolname, 'public'), a.privilege_type)
      from pg_attribute t join pg_class c on c.oid = t.attrelid cross join lateral aclexplode(t.attacl) a
      left join pg_roles r on r.oid = a.grantee
     where c.relnamespace = 'public'::regnamespace
    union all
    select format('funcao %s %s', p.oid::regprocedure, coalesce(r.rolname, 'public'))
      from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      left join pg_roles r on r.oid = a.grantee
     where p.pronamespace = 'public'::regnamespace and a.grantee <> p.proowner
    order by 1`);
  return rows.map((l) => l.p);
}

describe("privilégios padrão do projeto Supabase", () => {
  let fechado: string[];
  let aberto: string[];

  beforeAll(async () => {
    [fechado, aberto] = await Promise.all([
      criarBancoComMigrations().then(privilegios),
      criarBancoComMigrations({ privilegiosAbertos: true }).then(privilegios),
    ]);
  });

  it("o projeto que libera tudo termina com os mesmos privilégios do fechado", () => {
    expect(fechado.length).toBeGreaterThan(100);
    expect(aberto).toEqual(fechado);
  });

  it("visitante (anon) não tem privilégio em nenhuma tabela", () => {
    expect(aberto.filter((p) => / anon /.test(p) && !p.startsWith("funcao"))).toEqual([]);
  });
});
