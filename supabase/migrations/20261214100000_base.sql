-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 1/6: base
--
-- 1. Schema privado "eclesia" (funções internas; não é exposto pela API)
-- 2. Funções utilitárias: carimbo de auditoria, trava de organização,
--    bloqueio de exclusão e validação de CNPJ (numérico e alfanumérico)
-- 3. Perfis de usuário (criados automaticamente a partir do Supabase Auth)
-- 4. Administradores da plataforma
-- =============================================================================

create schema if not exists eclesia;
revoke all on schema eclesia from public;
grant usage on schema eclesia to authenticated;

-- -----------------------------------------------------------------------------
-- Carimbo de auditoria: criado_em/por e atualizado_em/por são sempre definidos
-- pelo banco, nunca pelo navegador.
-- -----------------------------------------------------------------------------
create function eclesia.carimbar_registro()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.criado_em := now();
    new.criado_por := (select auth.uid());
  else
    new.criado_em := old.criado_em;
    new.criado_por := old.criado_por;
  end if;
  new.atualizado_em := now();
  new.atualizado_por := (select auth.uid());
  return new;
end;
$$;

-- Nenhum registro pode ser movido de uma organização para outra.
create function eclesia.impedir_troca_de_organizacao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organizacao_id is distinct from old.organizacao_id then
    raise exception 'Não é permitido mover registros entre organizações.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Registros históricos não são excluídos: são inativados.
create function eclesia.impedir_exclusao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Registros de % não podem ser excluídos. Use a situação "inativa".', tg_table_name
    using errcode = '42501';
end;
$$;

-- -----------------------------------------------------------------------------
-- CNPJ: 12 caracteres 0-9/A-Z + 2 dígitos verificadores (formato alfanumérico
-- da Receita Federal, que também aceita todos os CNPJs numéricos).
-- Valor de cada caractere = código ASCII − 48.
-- -----------------------------------------------------------------------------
create function eclesia.cnpj_valido(p_cnpj text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := upper(coalesce(p_cnpj, ''));
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma int;
  resto int;
  dv1 int;
  dv2 int;
begin
  if v !~ '^[0-9A-Z]{12}[0-9]{2}$' then return false; end if;
  if v ~ '^(.)\1{13}$' then return false; end if;

  soma := 0;
  for i in 1..12 loop
    soma := soma + (ascii(substr(v, i, 1)) - 48) * pesos1[i];
  end loop;
  resto := soma % 11;
  dv1 := case when resto < 2 then 0 else 11 - resto end;

  soma := 0;
  for i in 1..13 loop
    soma := soma + (ascii(substr(v, i, 1)) - 48) * pesos2[i];
  end loop;
  resto := soma % 11;
  dv2 := case when resto < 2 then 0 else 11 - resto end;

  return dv1 = substr(v, 13, 1)::int and dv2 = substr(v, 14, 1)::int;
end;
$$;

-- -----------------------------------------------------------------------------
-- Perfis: um por usuário do Supabase Auth.
-- -----------------------------------------------------------------------------
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(trim(nome)) between 1 and 120),
  email text not null,
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index perfis_email_idx on public.perfis (lower(email));

create function eclesia.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger perfis_atualizado_em
  before update on public.perfis
  for each row execute function eclesia.tocar_atualizado_em();

-- Perfil automático no cadastro (o nome vem do metadado "nome" do formulário).
create function eclesia.criar_perfil_do_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := left(trim(coalesce(new.raw_user_meta_data ->> 'nome', '')), 120);
begin
  if v_nome = '' then
    v_nome := split_part(coalesce(new.email, 'Usuário'), '@', 1);
  end if;
  insert into public.perfis (id, nome, email)
  values (new.id, v_nome, lower(coalesce(new.email, '')))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger ao_criar_usuario_criar_perfil
  after insert on auth.users
  for each row execute function eclesia.criar_perfil_do_usuario();

-- Mantém o e-mail do perfil igual ao do login.
create function eclesia.sincronizar_email_do_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.perfis set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end;
$$;

create trigger ao_alterar_email_sincronizar_perfil
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function eclesia.sincronizar_email_do_perfil();

-- -----------------------------------------------------------------------------
-- Administradores da plataforma (equipe técnica do Eclésia Gestão).
-- Cadastro somente por SQL (ver docs/SEGURANCA.md). NÃO dá acesso automático
-- aos dados internos das organizações.
-- -----------------------------------------------------------------------------
create table public.administradores_plataforma (
  usuario_id uuid primary key references public.perfis (id),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create trigger administradores_plataforma_sem_exclusao
  before delete on public.administradores_plataforma
  for each row execute function eclesia.impedir_exclusao();
