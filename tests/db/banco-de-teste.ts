import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

/**
 * PostgreSQL em memória (PGlite) com o mínimo do Supabase que as migrations usam:
 * papéis anon/authenticated, auth.users e auth.uid(). Nada aqui acessa o Supabase real.
 *
 * Por padrão não há "alter default privileges": cada migration concede só o
 * necessário. Com `privilegiosAbertos`, simula o projeto Supabase que libera
 * sozinho tudo o que nasce no schema public.
 */
const SIMULACAO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    created_at timestamptz default now()
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;

  -- Storage do Supabase (só o que as migrations usam): buckets e objetos com RLS.
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid default nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    created_at timestamptz default now(),
    metadata jsonb,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant select on storage.buckets to authenticated;
`;

const PRIVILEGIOS_ABERTOS = ["tables", "sequences", "functions"]
  .map((tipo) => `alter default privileges for role postgres in schema public grant all on ${tipo} to anon, authenticated, service_role;`)
  .join("\n");

export const PASTA_MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");

export function arquivosDeMigration(): string[] {
  return readdirSync(PASTA_MIGRATIONS)
    .filter((nome) => nome.endsWith(".sql"))
    .sort();
}

export async function criarBancoComMigrations({
  privilegiosAbertos = false,
  ignorar = [],
}: { privilegiosAbertos?: boolean; ignorar?: string[] } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SIMULACAO_SUPABASE);
  if (privilegiosAbertos) await db.exec(PRIVILEGIOS_ABERTOS);
  for (const arquivo of arquivosDeMigration().filter((a) => !ignorar.includes(a))) {
    try {
      await db.exec(readFileSync(path.join(PASTA_MIGRATIONS, arquivo), "utf8"));
    } catch (erro) {
      throw new Error(`Falha ao aplicar ${arquivo}: ${(erro as Error).message}`);
    }
  }
  return db;
}

/** Cria um usuário no "Supabase Auth" simulado (o perfil nasce pelo gatilho). */
export async function criarUsuario(db: PGlite, email: string, nome = email.split("@")[0]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data)
     values (gen_random_uuid(), $1, jsonb_build_object('nome', $2::text)) returning id`,
    [email, nome],
  );
  return rows[0].id;
}

type Executor = Pick<Transaction, "query" | "exec">;

/**
 * Executa como usuário logado (papel authenticated + auth.uid()), numa transação.
 * Erros desfazem tudo o que foi feito dentro dela.
 */
export async function comoUsuario<T>(db: PGlite, usuarioId: string | null, fn: (tx: Executor) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(usuarioId ? "set local role authenticated" : "set local role anon");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [usuarioId ?? ""]);
    return fn(tx);
  });
}

/**
 * Executa como usuário e DESFAZ tudo no final (mesmo com sucesso). Útil para testar
 * escritas permitidas sem alterar o cenário compartilhado pelos outros testes.
 */
export async function simularComo<T>(db: PGlite, usuarioId: string, fn: (tx: Executor) => Promise<T>): Promise<T> {
  let resultado: T | undefined;
  await db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [usuarioId]);
    resultado = await fn(tx);
    await tx.rollback();
  });
  return resultado as T;
}

/** Atalho: consulta como usuário e devolve as linhas. */
export async function consultar<T = Record<string, unknown>>(
  db: PGlite,
  usuarioId: string | null,
  sql: string,
  parametros: unknown[] = [],
): Promise<T[]> {
  return comoUsuario(db, usuarioId, async (tx) => (await tx.query<T>(sql, parametros)).rows);
}

/** Primeira linha (ou erro). */
export async function umaLinha<T = Record<string, unknown>>(
  db: PGlite,
  usuarioId: string | null,
  sql: string,
  parametros: unknown[] = [],
): Promise<T> {
  const linhas = await consultar<T>(db, usuarioId, sql, parametros);
  if (linhas.length === 0) throw new Error(`Nenhuma linha: ${sql}`);
  return linhas[0];
}
