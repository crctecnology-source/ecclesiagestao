-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 5/6: auditoria
--
-- Toda inclusão, alteração e exclusão nas tabelas da estrutura e de acesso é
-- registrada por gatilho no banco (não depende da aplicação). O registro é
-- imutável: não pode ser alterado nem excluído, nem pela API nem por SQL comum.
-- =============================================================================

create table public.auditoria (
  id bigint generated always as identity primary key,
  organizacao_id uuid references public.organizacoes (id),
  usuario_id uuid,
  tabela text not null,
  registro_id uuid,
  operacao text not null check (operacao in ('INSERT', 'UPDATE', 'DELETE')),
  dados_anteriores jsonb,
  dados_novos jsonb,
  criado_em timestamptz not null default now()
);
create index auditoria_organizacao_data_idx on public.auditoria (organizacao_id, criado_em desc);
create index auditoria_registro_idx on public.auditoria (tabela, registro_id);

create function eclesia.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_linha jsonb := coalesce(v_depois, v_antes);
  v_organizacao uuid;
begin
  -- Segredos nunca vão para a auditoria.
  v_antes := v_antes - 'token_hash';
  v_depois := v_depois - 'token_hash';

  -- Alteração que não mudou nada (só carimbo) não gera registro.
  if tg_op = 'UPDATE'
     and (v_antes - 'atualizado_em' - 'atualizado_por') = (v_depois - 'atualizado_em' - 'atualizado_por') then
    return null;
  end if;

  v_organizacao := case
    when tg_table_name = 'organizacoes' then (v_linha ->> 'id')::uuid
    else (v_linha ->> 'organizacao_id')::uuid
  end;

  insert into public.auditoria (organizacao_id, usuario_id, tabela, registro_id, operacao, dados_anteriores, dados_novos)
  values (v_organizacao, (select auth.uid()), tg_table_name, (v_linha ->> 'id')::uuid, tg_op, v_antes, v_depois);
  return null;
end;
$$;

create function eclesia.impedir_alteracao_da_auditoria()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Registros de auditoria não podem ser alterados nem excluídos.' using errcode = '42501';
end;
$$;

create trigger auditoria_imutavel
  before update or delete on public.auditoria
  for each row execute function eclesia.impedir_alteracao_da_auditoria();
create trigger auditoria_sem_truncate
  before truncate on public.auditoria
  for each statement execute function eclesia.impedir_alteracao_da_auditoria();

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'organizacoes', 'denominacoes', 'pessoas_juridicas', 'igrejas', 'unidades',
    'organizacao_usuarios', 'acessos_usuario', 'permissoes_individuais', 'convites'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function eclesia.registrar_auditoria()',
      v_tabela || '_auditoria', v_tabela
    );
  end loop;
end;
$$;

-- Administradores da plataforma também ficam registrados.
create trigger administradores_plataforma_auditoria
  after insert or update on public.administradores_plataforma
  for each row execute function eclesia.registrar_auditoria();

alter table public.auditoria enable row level security;

create policy "auditoria: admin da organizacao le" on public.auditoria
  for select to authenticated
  using (organizacao_id is not null and eclesia.eh_admin_organizacao(organizacao_id));

revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
