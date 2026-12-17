-- =============================================================================
-- Eclésia Gestão — Fase 7 — Migration 12: transferências de membros
--
-- Decisões com o Carlos (17/12/2026):
-- - Interna (entre unidades da organização): a origem pede e o destino aceita
--   ou recusa (com motivo). Só ao aceitar o membro muda de unidade. Quem alcança
--   as duas unidades faz os dois passos.
-- - Externa (para outra igreja, fora do sistema): só o registro da saída, com a
--   carta de transferência para imprimir. O membro fica "transferido" e o
--   cadastro permanece no histórico. Entrada vinda de fora segue o cadastro normal.
-- - Uma pessoa por vez. As funções ministeriais em exercício são encerradas na
--   data da transferência.
-- - Antes de aceitar, o destino vê só dados básicos (nome, nascimento, batismo,
--   membro desde, observação do pedido), por função; a ficha completa só depois
--   de aceitar, quando o membro já é da unidade (RLS dos membros).
--
-- Permissões (módulo "transferencias"; matriz padrão: adm. org. 3, adm. igreja 3,
-- secretaria 2, resp. filial 1, consulta 1, financeiro 0):
-- - Lê a transferência quem tem consulta (1) na unidade de origem ou de destino.
-- - Pede, cancela e registra saída: edição (2) na unidade de origem.
-- - Aceita e recusa: edição (2) na unidade de destino.
-- Tudo passa por funções: a tabela não aceita gravação direta.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Situação "transferido" nos membros
-- -----------------------------------------------------------------------------
alter table public.membros drop constraint membros_situacao_check;
alter table public.membros add constraint membros_situacao_check check (situacao in ('ativo', 'inativo', 'transferido'));
alter table public.membros_situacoes drop constraint membros_situacoes_situacao_anterior_check;
alter table public.membros_situacoes add constraint membros_situacoes_situacao_anterior_check
  check (situacao_anterior in ('ativo', 'inativo', 'transferido'));
alter table public.membros_situacoes drop constraint membros_situacoes_situacao_nova_check;
alter table public.membros_situacoes add constraint membros_situacoes_situacao_nova_check
  check (situacao_nova in ('ativo', 'inativo', 'transferido'));
alter table public.membros_situacoes drop constraint membros_situacoes_check;
alter table public.membros_situacoes add constraint membros_situacoes_check
  check (situacao_nova = 'ativo' or motivo is not null);

-- -----------------------------------------------------------------------------
-- Transferências
-- -----------------------------------------------------------------------------
create table public.transferencias_membros (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  membro_id uuid not null,
  tipo text not null check (tipo in ('interna', 'externa')),
  unidade_origem_id uuid not null,
  unidade_destino_id uuid,
  destino_externo text check (destino_externo is null or char_length(trim(destino_externo)) between 3 and 200),
  cidade_destino text check (cidade_destino is null or char_length(trim(cidade_destino)) between 2 and 100),
  -- Nome no momento do pedido: o histórico continua legível para a origem depois da mudança.
  nome_membro text not null,
  observacao text check (observacao is null or char_length(trim(observacao)) between 3 and 500),
  situacao text not null check (situacao in ('pendente', 'concluida', 'recusada', 'cancelada')),
  data_transferencia date,
  motivo_recusa text check (motivo_recusa is null or char_length(trim(motivo_recusa)) between 5 and 500),
  decidido_por uuid,
  decidido_em timestamptz,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  check ((tipo = 'interna') = (unidade_destino_id is not null)),
  check ((tipo = 'externa') = (destino_externo is not null)),
  check (unidade_destino_id is distinct from unidade_origem_id),
  check (tipo = 'interna' or situacao = 'concluida'),
  check ((situacao = 'concluida') = (data_transferencia is not null)),
  check ((situacao = 'recusada') = (motivo_recusa is not null)),
  check ((situacao = 'pendente') = (decidido_em is null)),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id),
  foreign key (unidade_origem_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (unidade_destino_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create unique index transferencias_uma_pendente_por_membro on public.transferencias_membros (membro_id) where situacao = 'pendente';
create index transferencias_organizacao_idx on public.transferencias_membros (organizacao_id, situacao, criado_em desc);
create index transferencias_membro_idx on public.transferencias_membros (membro_id, criado_em desc);
create index transferencias_origem_idx on public.transferencias_membros (unidade_origem_id);
create index transferencias_destino_idx on public.transferencias_membros (unidade_destino_id) where unidade_destino_id is not null;

-- O registro não muda depois de decidido; os dados do pedido nunca mudam.
create function eclesia.validar_transferencia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.situacao <> 'pendente' then
    raise exception 'Transferência já decidida não muda.' using errcode = '22023';
  end if;
  if (new.membro_id, new.tipo, new.unidade_origem_id, new.unidade_destino_id, new.destino_externo, new.cidade_destino, new.nome_membro, new.observacao)
     is distinct from
     (old.membro_id, old.tipo, old.unidade_origem_id, old.unidade_destino_id, old.destino_externo, old.cidade_destino, old.nome_membro, old.observacao) then
    raise exception 'Os dados do pedido de transferência não mudam.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger transferencias_validacao before update on public.transferencias_membros
  for each row execute function eclesia.validar_transferencia();

do $$
begin
  execute 'create trigger transferencias_membros_carimbo before insert or update on public.transferencias_membros
             for each row execute function eclesia.carimbar_registro()';
  execute 'create trigger transferencias_membros_trava_organizacao before update on public.transferencias_membros
             for each row execute function eclesia.impedir_troca_de_organizacao()';
  execute 'create trigger transferencias_membros_sem_exclusao before delete on public.transferencias_membros
             for each row execute function eclesia.impedir_exclusao()';
  -- Envolve dados de membro (nome, observação): auditoria só com os nomes dos campos.
  execute 'create trigger transferencias_membros_auditoria after insert or update or delete on public.transferencias_membros
             for each row execute function eclesia.registrar_auditoria_minima()';
end;
$$;

alter table public.transferencias_membros enable row level security;
create policy "transferencias: consulta na origem ou no destino le" on public.transferencias_membros
  for select to authenticated
  using (
    eclesia.nivel_permissao(unidade_origem_id, 'transferencias') >= 1
    or (unidade_destino_id is not null and eclesia.nivel_permissao(unidade_destino_id, 'transferencias') >= 1)
  );
-- Sem políticas de gravação: só as funções abaixo gravam.
grant select on public.transferencias_membros to authenticated;

-- -----------------------------------------------------------------------------
-- Mudança de igreja só pela transferência aceita
-- A regra antiga recusava qualquer mudança de igreja; agora aceita a que vem de
-- uma transferência concluída nesta mesma transação para esta unidade.
-- -----------------------------------------------------------------------------
create or replace function eclesia.validar_membro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nova record;
  v_igreja_antiga uuid;
begin
  if tg_op = 'INSERT' then
    new.situacao := 'ativo';
  end if;
  if new.membro_desde > current_date then
    raise exception 'A data de entrada não pode ser no futuro.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' or new.unidade_id is distinct from old.unidade_id then
    select u.igreja_id, u.situacao into v_nova from public.unidades u where u.id = new.unidade_id;
    if v_nova.situacao is distinct from 'ativa' then
      raise exception 'A unidade está inativa.' using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' then
      select u.igreja_id into v_igreja_antiga from public.unidades u where u.id = old.unidade_id;
      if v_nova.igreja_id is distinct from v_igreja_antiga and not exists (
        select 1 from public.transferencias_membros t
        where t.membro_id = new.id and t.tipo = 'interna' and t.situacao = 'concluida'
          and t.unidade_destino_id = new.unidade_id and t.decidido_em = now()
      ) then
        raise exception 'Para levar o membro a outra igreja, use a transferência de membros.' using errcode = '22023';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

-- Trava a transferência pendente; devolve a linha. Erro se não existe/não pendente.
create function eclesia.travar_transferencia_pendente(p_id uuid)
returns public.transferencias_membros
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.transferencias_membros;
begin
  select * into v from public.transferencias_membros t where t.id = p_id for update;
  if v.id is null or (eclesia.nivel_permissao(v.unidade_origem_id, 'transferencias') < 1
                      and eclesia.nivel_permissao(v.unidade_destino_id, 'transferencias') < 1) then
    raise exception 'Transferência não encontrada.' using errcode = 'P0002';
  end if;
  if v.situacao <> 'pendente' then
    raise exception 'Esta transferência já foi decidida.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Encerra as funções em exercício do membro na data informada.
create function eclesia.encerrar_funcoes_do_membro(p_membro_id uuid, p_data date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.membro_funcoes
  set data_fim = greatest(p_data, coalesce(data_inicio, p_data))
  where membro_id = p_membro_id and data_fim is null;
$$;

-- -----------------------------------------------------------------------------
-- API (só authenticated)
-- -----------------------------------------------------------------------------

-- Unidades ativas da organização (nome e igreja), para escolher o destino e
-- mostrar o nome do outro lado. Só para quem usa transferências.
create function public.unidades_para_transferencia(p_organizacao_id uuid)
returns table (id uuid, nome text, igreja text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if eclesia.nivel_maximo(p_organizacao_id, 'transferencias') < 1 then
    return;
  end if;
  return query
    select u.id, u.nome, i.nome
    from public.unidades u join public.igrejas i on i.id = u.igreja_id
    where u.organizacao_id = p_organizacao_id and u.situacao = 'ativa'
    order by i.nome, u.nome;
end;
$$;

-- Pede a transferência interna. Edição na origem (unidade atual do membro).
create function public.solicitar_transferencia(p_membro_id uuid, p_unidade_destino_id uuid, p_observacao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membro public.membros;
  v_destino public.unidades;
  v_observacao text := nullif(trim(coalesce(p_observacao, '')), '');
  v_id uuid;
begin
  select * into v_membro from public.membros m where m.id = p_membro_id for update;
  if v_membro.id is null or eclesia.nivel_permissao(v_membro.unidade_id, 'transferencias') < 2 then
    raise exception 'Membro não encontrado ou sem permissão para transferi-lo.' using errcode = '42501';
  end if;
  if v_membro.situacao <> 'ativo' then
    raise exception 'Só membros ativos podem ser transferidos.' using errcode = '22023';
  end if;
  select * into v_destino from public.unidades u where u.id = p_unidade_destino_id;
  if v_destino.id is null or v_destino.organizacao_id <> v_membro.organizacao_id or v_destino.situacao <> 'ativa' then
    raise exception 'Escolha uma unidade ativa da organização.' using errcode = '22023';
  end if;
  if v_destino.id = v_membro.unidade_id then
    raise exception 'O membro já é desta unidade.' using errcode = '22023';
  end if;
  if exists (select 1 from public.transferencias_membros t where t.membro_id = p_membro_id and t.situacao = 'pendente') then
    raise exception 'Já existe um pedido de transferência pendente para este membro.' using errcode = '22023';
  end if;

  insert into public.transferencias_membros (organizacao_id, membro_id, tipo, unidade_origem_id, unidade_destino_id, nome_membro, observacao, situacao)
  values (v_membro.organizacao_id, v_membro.id, 'interna', v_membro.unidade_id, v_destino.id, v_membro.nome, v_observacao, 'pendente')
  returning id into v_id;
  return v_id;
end;
$$;

-- Dados básicos do membro para decidir (nascimento e batismo vêm da ficha).
-- Só enquanto pendente, para quem edita transferências na origem ou no destino.
create function public.dados_para_transferencia(p_id uuid)
returns table (nome text, data_nascimento date, data_batismo date, membro_desde date, situacao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.transferencias_membros;
begin
  select * into v from public.transferencias_membros t where t.id = p_id;
  if v.id is null or v.situacao <> 'pendente'
     or (eclesia.nivel_permissao(v.unidade_origem_id, 'transferencias') < 2
         and eclesia.nivel_permissao(v.unidade_destino_id, 'transferencias') < 2) then
    return;
  end if;
  return query
    select m.nome, d.data_nascimento, d.data_batismo, m.membro_desde, m.situacao
    from public.membros m left join public.membros_dados_pessoais d on d.membro_id = m.id
    where m.id = v.membro_id;
end;
$$;

-- Aceita: edição no destino. O membro muda de unidade e as funções em exercício são encerradas.
create function public.aceitar_transferencia(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.transferencias_membros := eclesia.travar_transferencia_pendente(p_id);
  v_membro public.membros;
  v_hoje date := eclesia.hoje();
begin
  if eclesia.nivel_permissao(v.unidade_destino_id, 'transferencias') < 2 then
    raise exception 'Só quem edita transferências na unidade de destino pode aceitar.' using errcode = '42501';
  end if;
  select * into v_membro from public.membros m where m.id = v.membro_id for update;
  if v_membro.situacao <> 'ativo' or v_membro.unidade_id <> v.unidade_origem_id then
    raise exception 'O membro mudou desde o pedido (situação ou unidade). Recuse e peça de novo.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.unidades u where u.id = v.unidade_destino_id and u.situacao = 'ativa') then
    raise exception 'A unidade de destino está inativa.' using errcode = '22023';
  end if;

  update public.transferencias_membros
  set situacao = 'concluida', data_transferencia = v_hoje, decidido_por = auth.uid(), decidido_em = now()
  where id = v.id;
  perform eclesia.encerrar_funcoes_do_membro(v.membro_id, v_hoje);
  update public.membros set unidade_id = v.unidade_destino_id where id = v.membro_id;
end;
$$;

-- Recusa: edição no destino, com motivo.
create function public.recusar_transferencia(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.transferencias_membros := eclesia.travar_transferencia_pendente(p_id);
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if eclesia.nivel_permissao(v.unidade_destino_id, 'transferencias') < 2 then
    raise exception 'Só quem edita transferências na unidade de destino pode recusar.' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe o motivo da recusa (entre 5 e 500 caracteres).' using errcode = '22023';
  end if;
  update public.transferencias_membros
  set situacao = 'recusada', motivo_recusa = v_motivo, decidido_por = auth.uid(), decidido_em = now()
  where id = v.id;
end;
$$;

-- Cancela o pedido: edição na origem.
create function public.cancelar_transferencia(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.transferencias_membros := eclesia.travar_transferencia_pendente(p_id);
begin
  if eclesia.nivel_permissao(v.unidade_origem_id, 'transferencias') < 2 then
    raise exception 'Só quem edita transferências na unidade de origem pode cancelar.' using errcode = '42501';
  end if;
  update public.transferencias_membros
  set situacao = 'cancelada', decidido_por = auth.uid(), decidido_em = now()
  where id = v.id;
end;
$$;

-- Registra a saída para outra igreja (fora do sistema): edição na origem.
-- O membro fica "transferido" (histórico de situação) e as funções são encerradas.
create function public.registrar_saida_externa(p_membro_id uuid, p_destino text, p_cidade text, p_data date, p_observacao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membro public.membros;
  v_destino text := nullif(trim(coalesce(p_destino, '')), '');
  v_cidade text := nullif(trim(coalesce(p_cidade, '')), '');
  v_observacao text := nullif(trim(coalesce(p_observacao, '')), '');
  v_id uuid;
begin
  select * into v_membro from public.membros m where m.id = p_membro_id for update;
  if v_membro.id is null or eclesia.nivel_permissao(v_membro.unidade_id, 'transferencias') < 2 then
    raise exception 'Membro não encontrado ou sem permissão para transferi-lo.' using errcode = '42501';
  end if;
  if v_membro.situacao = 'transferido' then
    raise exception 'O membro já foi transferido.' using errcode = '22023';
  end if;
  if v_destino is null or char_length(v_destino) not between 3 and 200 then
    raise exception 'Informe a igreja de destino.' using errcode = '22023';
  end if;
  if p_data is null or p_data > eclesia.hoje() or p_data < date '1900-01-01' then
    raise exception 'Informe a data da transferência (não pode ser no futuro).' using errcode = '22023';
  end if;
  if exists (select 1 from public.transferencias_membros t where t.membro_id = p_membro_id and t.situacao = 'pendente') then
    raise exception 'Há um pedido de transferência interna pendente. Cancele-o antes.' using errcode = '22023';
  end if;

  insert into public.transferencias_membros (
    organizacao_id, membro_id, tipo, unidade_origem_id, destino_externo, cidade_destino, nome_membro, observacao,
    situacao, data_transferencia, decidido_por, decidido_em
  ) values (
    v_membro.organizacao_id, v_membro.id, 'externa', v_membro.unidade_id, v_destino, v_cidade, v_membro.nome, v_observacao,
    'concluida', p_data, auth.uid(), now()
  ) returning id into v_id;

  perform eclesia.encerrar_funcoes_do_membro(v_membro.id, p_data);
  update public.membros set situacao = 'transferido' where id = v_membro.id;
  insert into public.membros_situacoes (organizacao_id, membro_id, situacao_anterior, situacao_nova, motivo)
  values (v_membro.organizacao_id, v_membro.id, v_membro.situacao, 'transferido', left('Transferido para ' || v_destino, 500));
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  eclesia.validar_transferencia(),
  eclesia.travar_transferencia_pendente(uuid),
  eclesia.encerrar_funcoes_do_membro(uuid, date)
from public;

revoke all on function
  public.unidades_para_transferencia(uuid),
  public.solicitar_transferencia(uuid, uuid, text),
  public.dados_para_transferencia(uuid),
  public.aceitar_transferencia(uuid),
  public.recusar_transferencia(uuid, text),
  public.cancelar_transferencia(uuid),
  public.registrar_saida_externa(uuid, text, text, date, text)
from public, anon;
grant execute on function
  public.unidades_para_transferencia(uuid),
  public.solicitar_transferencia(uuid, uuid, text),
  public.dados_para_transferencia(uuid),
  public.aceitar_transferencia(uuid),
  public.recusar_transferencia(uuid, text),
  public.cancelar_transferencia(uuid),
  public.registrar_saida_externa(uuid, text, text, date, text)
to authenticated;
