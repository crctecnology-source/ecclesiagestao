-- =============================================================================
-- Eclésia Gestão — Fase 8 — Migration 13: notificações no painel
--
-- Decisões com o Carlos (17/12/2026):
-- - Avisos só no painel por enquanto (sem e-mail: não há provedor configurado).
--   O registro do aviso fica pronto para um envio por e-mail futuro.
-- - Cada aviso vai para quem pode agir: edição (2) no módulo de origem, na
--   unidade (ou CNPJ) do aviso, e acesso ao módulo "notificacoes" (1) lá.
--   A permissão é conferida na leitura (RLS), não no momento do aviso: quem
--   perde o acesso deixa de ver; quem ganha passa a ver os avisos em aberto.
-- - Vencimento de documentos: sem agendador. Ao abrir o painel, o banco cria
--   os avisos que ainda não existem (marcos de 60, 30 e 15 dias e vencido),
--   um por documento, versão e marco, e encerra os que perderam o sentido.
--
-- Eventos:
-- - transferencia_pedida: pedido entre unidades → unidade de destino.
-- - transferencia_decidida: aceite ou recusa → unidade de origem.
-- - solicitacao_cadastro: nova solicitação pelo link público → unidade.
-- - inscricao_batismo: nova inscrição pelo link público → unidade.
-- - documento_vencendo / documento_vencido → unidade ou CNPJ do documento.
-- Pedidos, solicitações e inscrições decididos marcam o aviso como resolvido.
--
-- Leitura (lido/não lido) é por usuário, em notificacoes_leituras.
-- Nada é gravado direto pelo navegador: só gatilhos e funções.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  tipo text not null check (tipo in (
    'transferencia_pedida', 'transferencia_decidida', 'solicitacao_cadastro',
    'inscricao_batismo', 'documento_vencendo', 'documento_vencido'
  )),
  modulo text not null check (modulo in ('transferencias', 'secretaria', 'batismo', 'documentos')),
  unidade_id uuid,
  pessoa_juridica_id uuid,
  titulo text not null check (char_length(titulo) between 3 and 300),
  link text not null check (link ~ '^/painel/[a-z0-9/-]+$'),
  referencia_id uuid not null,
  -- Evita aviso repetido do mesmo evento.
  chave text not null unique check (char_length(chave) between 3 and 200),
  resolvida_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (id, organizacao_id),
  check ((unidade_id is null) <> (pessoa_juridica_id is null)),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id)
);
create index notificacoes_organizacao_idx on public.notificacoes (organizacao_id, criado_em desc);
create index notificacoes_referencia_idx on public.notificacoes (referencia_id);

create table public.notificacoes_leituras (
  notificacao_id uuid not null references public.notificacoes (id),
  usuario_id uuid not null references public.perfis (id),
  lida_em timestamptz not null default now(),
  primary key (notificacao_id, usuario_id)
);
create index notificacoes_leituras_usuario_idx on public.notificacoes_leituras (usuario_id);

-- -----------------------------------------------------------------------------
-- Quem vê o aviso
-- -----------------------------------------------------------------------------
create function eclesia.pode_ver_notificacao(p_unidade_id uuid, p_pessoa_juridica_id uuid, p_modulo text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_unidade_id is not null then
    return eclesia.nivel_permissao(p_unidade_id, p_modulo) >= 2
       and eclesia.nivel_permissao(p_unidade_id, 'notificacoes') >= 1;
  end if;
  if p_pessoa_juridica_id is not null then
    return eclesia.nivel_no_cnpj(p_pessoa_juridica_id, p_modulo) >= 2
       and eclesia.nivel_no_cnpj(p_pessoa_juridica_id, 'notificacoes') >= 1;
  end if;
  return false;
end;
$$;

alter table public.notificacoes enable row level security;
create policy "notificacoes: quem pode agir le" on public.notificacoes
  for select to authenticated
  using (eclesia.pode_ver_notificacao(unidade_id, pessoa_juridica_id, modulo));
grant select on public.notificacoes to authenticated;

alter table public.notificacoes_leituras enable row level security;
create policy "notificacoes_leituras: o proprio usuario le" on public.notificacoes_leituras
  for select to authenticated
  using (usuario_id = (select auth.uid()));
grant select on public.notificacoes_leituras to authenticated;

-- -----------------------------------------------------------------------------
-- Criação e encerramento (uso interno)
-- -----------------------------------------------------------------------------
create function eclesia.criar_notificacao(
  p_organizacao_id uuid, p_tipo text, p_modulo text, p_unidade_id uuid, p_pessoa_juridica_id uuid,
  p_titulo text, p_link text, p_referencia_id uuid, p_chave text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notificacoes (organizacao_id, tipo, modulo, unidade_id, pessoa_juridica_id, titulo, link, referencia_id, chave)
  values (p_organizacao_id, p_tipo, p_modulo, p_unidade_id, p_pessoa_juridica_id, left(p_titulo, 300), p_link, p_referencia_id, p_chave)
  on conflict (chave) do nothing;
$$;

create function eclesia.resolver_notificacoes(p_referencia_id uuid, p_tipo text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set resolvida_em = now()
  where referencia_id = p_referencia_id and tipo = p_tipo and resolvida_em is null;
$$;

create function eclesia.nome_da_unidade(p_unidade_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select u.nome from public.unidades u where u.id = p_unidade_id $$;

-- -----------------------------------------------------------------------------
-- Gatilhos dos eventos
-- -----------------------------------------------------------------------------
create function eclesia.notificar_transferencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.tipo = 'interna' and new.situacao = 'pendente' then
      perform eclesia.criar_notificacao(
        new.organizacao_id, 'transferencia_pedida', 'transferencias', new.unidade_destino_id, null,
        'Pedido de transferência: ' || new.nome_membro || ', vindo de ' || coalesce(eclesia.nome_da_unidade(new.unidade_origem_id), 'outra unidade'),
        '/painel/transferencias/' || new.id, new.id, 'transferencia:' || new.id || ':pedido');
    end if;
  elsif old.situacao = 'pendente' and new.situacao <> 'pendente' then
    perform eclesia.resolver_notificacoes(new.id, 'transferencia_pedida');
    if new.situacao in ('concluida', 'recusada') then
      perform eclesia.criar_notificacao(
        new.organizacao_id, 'transferencia_decidida', 'transferencias', new.unidade_origem_id, null,
        'Transferência ' || case new.situacao when 'concluida' then 'aceita' else 'recusada' end
          || ': ' || new.nome_membro || ' (' || coalesce(eclesia.nome_da_unidade(new.unidade_destino_id), 'destino') || ')',
        '/painel/transferencias/' || new.id, new.id, 'transferencia:' || new.id || ':decisao');
    end if;
  end if;
  return null;
end;
$$;
create trigger transferencias_membros_notificar after insert or update of situacao on public.transferencias_membros
  for each row execute function eclesia.notificar_transferencia();

create function eclesia.notificar_solicitacao_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.situacao = 'pendente' then
      perform eclesia.criar_notificacao(
        new.organizacao_id, 'solicitacao_cadastro', 'secretaria', new.unidade_id, null,
        'Nova solicitação de cadastro: ' || new.nome,
        '/painel/secretaria/solicitacoes/' || new.id, new.id, 'solicitacao:' || new.id);
    end if;
  elsif old.situacao = 'pendente' and new.situacao <> 'pendente' then
    perform eclesia.resolver_notificacoes(new.id, 'solicitacao_cadastro');
  end if;
  return null;
end;
$$;
create trigger solicitacoes_cadastro_notificar after insert or update of situacao on public.solicitacoes_cadastro
  for each row execute function eclesia.notificar_solicitacao_cadastro();

create function eclesia.notificar_inscricao_batismo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.situacao = 'pendente' then
      perform eclesia.criar_notificacao(
        new.organizacao_id, 'inscricao_batismo', 'batismo', new.unidade_id, null,
        'Nova inscrição de batismo: ' || new.nome,
        '/painel/batismo/inscricoes/' || new.id, new.id, 'inscricao:' || new.id);
    end if;
  elsif old.situacao = 'pendente' and new.situacao <> 'pendente' then
    perform eclesia.resolver_notificacoes(new.id, 'inscricao_batismo');
  end if;
  return null;
end;
$$;
create trigger inscricoes_batismo_notificar after insert or update of situacao on public.inscricoes_batismo
  for each row execute function eclesia.notificar_inscricao_batismo();

-- -----------------------------------------------------------------------------
-- Vencimento de documentos (gerado ao abrir o painel)
-- -----------------------------------------------------------------------------
-- Marco atual de cada documento ativo com validade: vencido, 15, 30 ou 60 dias.
-- Cria o aviso do marco (se ainda não existe) e encerra os avisos de marcos ou
-- versões anteriores e os de documentos renovados, arquivados ou fora da janela.
create function eclesia.gerar_avisos_vencimento(p_organizacao_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with marcos as (
    select d.id as documento_id, d.unidade_id, d.pessoa_juridica_id, d.titulo, d.vence_em, m.marco,
           'documento:' || d.id || ':v' || d.versao_atual || ':' || m.marco as chave
    from public.documentos d
    cross join lateral (
      select case
        when d.vence_em < eclesia.hoje() then 'vencido'
        when d.vence_em - eclesia.hoje() <= 15 then '15'
        when d.vence_em - eclesia.hoje() <= 30 then '30'
        when d.vence_em - eclesia.hoje() <= 60 then '60'
      end as marco
    ) m
    where d.organizacao_id = p_organizacao_id
      and d.situacao = 'ativo'
      and d.vence_em is not null
      and m.marco is not null
  ),
  novos as (
    insert into public.notificacoes (organizacao_id, tipo, modulo, unidade_id, pessoa_juridica_id, titulo, link, referencia_id, chave)
    select p_organizacao_id,
           case when x.marco = 'vencido' then 'documento_vencido' else 'documento_vencendo' end,
           'documentos', x.unidade_id, x.pessoa_juridica_id,
           left(case when x.marco = 'vencido'
                  then 'Documento vencido: ' || x.titulo || ' (venceu em ' || to_char(x.vence_em, 'DD/MM/YYYY') || ')'
                  else x.titulo || ' vence em ' || to_char(x.vence_em, 'DD/MM/YYYY') || ' (' || x.marco || ' dias ou menos)'
                end, 300),
           '/painel/documentos/' || x.documento_id, x.documento_id, x.chave
    from marcos x
    on conflict (chave) do nothing
    returning 1
  )
  update public.notificacoes n set resolvida_em = now()
  where n.organizacao_id = p_organizacao_id
    and n.tipo in ('documento_vencendo', 'documento_vencido')
    and n.resolvida_em is null
    and not exists (select 1 from marcos x where x.chave = n.chave);
end;
$$;

-- -----------------------------------------------------------------------------
-- Funções chamadas pela aplicação
-- -----------------------------------------------------------------------------
-- Gera os avisos de vencimento e devolve quantos avisos em aberto (não lidos e
-- não resolvidos) o usuário tem na organização.
create function public.atualizar_notificacoes(p_organizacao_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not eclesia.eh_membro(p_organizacao_id) then
    return 0;
  end if;
  perform eclesia.gerar_avisos_vencimento(p_organizacao_id);
  return (
    select count(*)::integer
    from public.notificacoes n
    where n.organizacao_id = p_organizacao_id
      and n.resolvida_em is null
      and not exists (select 1 from public.notificacoes_leituras l
                      where l.notificacao_id = n.id and l.usuario_id = (select auth.uid()))
      and eclesia.pode_ver_notificacao(n.unidade_id, n.pessoa_juridica_id, n.modulo)
  );
end;
$$;

-- Marca como lidos os avisos indicados (ou todos, com p_ids nulo) que o
-- usuário pode ver na organização.
create function public.marcar_notificacoes_lidas(p_organizacao_id uuid, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := (select auth.uid());
  v_total integer;
begin
  if v_usuario is null or not eclesia.eh_membro(p_organizacao_id) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  insert into public.notificacoes_leituras (notificacao_id, usuario_id)
  select n.id, v_usuario
  from public.notificacoes n
  where n.organizacao_id = p_organizacao_id
    and (p_ids is null or n.id = any (p_ids))
    and eclesia.pode_ver_notificacao(n.unidade_id, n.pessoa_juridica_id, n.modulo)
  on conflict do nothing;
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

-- -----------------------------------------------------------------------------
-- Avisos dos pedidos que já estavam pendentes
-- -----------------------------------------------------------------------------
select eclesia.criar_notificacao(t.organizacao_id, 'transferencia_pedida', 'transferencias', t.unidade_destino_id, null,
  'Pedido de transferência: ' || t.nome_membro || ', vindo de ' || coalesce(eclesia.nome_da_unidade(t.unidade_origem_id), 'outra unidade'),
  '/painel/transferencias/' || t.id, t.id, 'transferencia:' || t.id || ':pedido')
from public.transferencias_membros t where t.tipo = 'interna' and t.situacao = 'pendente';

select eclesia.criar_notificacao(s.organizacao_id, 'solicitacao_cadastro', 'secretaria', s.unidade_id, null,
  'Nova solicitação de cadastro: ' || s.nome, '/painel/secretaria/solicitacoes/' || s.id, s.id, 'solicitacao:' || s.id)
from public.solicitacoes_cadastro s where s.situacao = 'pendente';

select eclesia.criar_notificacao(i.organizacao_id, 'inscricao_batismo', 'batismo', i.unidade_id, null,
  'Nova inscrição de batismo: ' || i.nome, '/painel/batismo/inscricoes/' || i.id, i.id, 'inscricao:' || i.id)
from public.inscricoes_batismo i where i.situacao = 'pendente';

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  eclesia.pode_ver_notificacao(uuid, uuid, text),
  eclesia.criar_notificacao(uuid, text, text, uuid, uuid, text, text, uuid, text),
  eclesia.resolver_notificacoes(uuid, text),
  eclesia.nome_da_unidade(uuid),
  eclesia.notificar_transferencia(),
  eclesia.notificar_solicitacao_cadastro(),
  eclesia.notificar_inscricao_batismo(),
  eclesia.gerar_avisos_vencimento(uuid)
from public;
-- Usada pela política de leitura.
grant execute on function eclesia.pode_ver_notificacao(uuid, uuid, text) to authenticated;

revoke all on function
  public.atualizar_notificacoes(uuid),
  public.marcar_notificacoes_lidas(uuid, uuid[])
from public, anon;
grant execute on function
  public.atualizar_notificacoes(uuid),
  public.marcar_notificacoes_lidas(uuid, uuid[])
to authenticated;
