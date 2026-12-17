-- =============================================================================
-- Eclésia Gestão — Fase 5 — Migration 10: batismo
--
-- Fluxo: link público → inscrição (pendente) → análise (aprovada ou recusada,
-- sempre por alguém da igreja) → preparação → agendamento numa celebração →
-- registro do batismo realizado. Regra fundamental: inscrição de batismo
-- nunca é aprovada automaticamente.
--
-- Decisões com o Carlos (16/12/2026):
-- - Os links de batismo reaproveitam a tabela de links públicos (campo
--   "finalidade"); a permissão segue o módulo da finalidade.
-- - Organização por celebração: a igreja cria a celebração (data, local,
--   unidade) e coloca nela os candidatos aprovados. Cada candidato tem
--   "preparação concluída" com data.
-- - Ao registrar o batismo: se o candidato já é membro, a data vai para a
--   ficha; se não é, quem registra decide na hora se cria o membro. Nada é
--   criado sozinho.
-- - Menores de 18 anos podem se inscrever, com nome e telefone do responsável
--   legal e o aceite dado pelo responsável (LGPD, art. 14).
-- - Formulário com dados essenciais: nome, nascimento, CPF (opcional),
--   telefone, e-mail, relação com a igreja e mensagem.
--
-- Acesso público (sem login): consultar_link_cadastro (agora informa a
-- finalidade) e a nova enviar_inscricao_batismo. O público não lê tabelas.
--
-- Permissões (módulo "batismo", na unidade):
-- - Consulta (1): vê links e celebrações.
-- - Edição (2): cria links e celebrações, vê e conduz as inscrições.
--   Ligar ou criar membro também exige edição em membros na unidade dele.
-- =============================================================================

-- Data de hoje no fuso de Brasília (o banco roda em UTC).
create function eclesia.hoje()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- -----------------------------------------------------------------------------
-- Links públicos: finalidade (cadastro de membro ou inscrição de batismo)
-- -----------------------------------------------------------------------------
alter table public.links_cadastro
  add column finalidade text not null default 'cadastro' check (finalidade in ('cadastro', 'batismo'));
create index links_cadastro_finalidade_idx on public.links_cadastro (organizacao_id, finalidade, criado_em desc);

-- Módulo que governa o link.
create function eclesia.modulo_do_link(p_finalidade text)
returns text
language sql
immutable
set search_path = ''
as $$ select case when p_finalidade = 'batismo' then 'batismo' else 'secretaria' end $$;

create or replace function eclesia.validar_link_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- O código é sempre gerado aqui; ninguém escolhe o próprio código.
    new.codigo := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    new.envios := 0;
    new.situacao := 'ativo';
    if not exists (select 1 from public.unidades u where u.id = new.unidade_id and u.situacao = 'ativa') then
      raise exception 'A unidade está inativa.' using errcode = '22023';
    end if;
  else
    if new.codigo is distinct from old.codigo or new.unidade_id is distinct from old.unidade_id
       or new.finalidade is distinct from old.finalidade then
      raise exception 'O código, a unidade e a finalidade do link não mudam. Crie outro link.' using errcode = '22023';
    end if;
    if old.situacao = 'desativado' and (new.situacao <> 'desativado' or new.expira_em is distinct from old.expira_em
        or new.limite_envios is distinct from old.limite_envios or new.titulo is distinct from old.titulo) then
      raise exception 'Link desativado não pode ser alterado. Crie outro link.' using errcode = '22023';
    end if;
  end if;
  if tg_op = 'INSERT' or new.expira_em is distinct from old.expira_em then
    if new.expira_em <= now() then
      raise exception 'A validade precisa ser uma data futura.' using errcode = '22023';
    end if;
    if new.expira_em > now() + interval '366 days' then
      raise exception 'A validade máxima do link é de 1 ano.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

drop policy "links: consulta da secretaria na unidade le" on public.links_cadastro;
drop policy "links: edicao da secretaria na unidade cria" on public.links_cadastro;
drop policy "links: edicao da secretaria na unidade altera" on public.links_cadastro;

create policy "links: consulta do modulo na unidade le" on public.links_cadastro
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, eclesia.modulo_do_link(finalidade)) >= 1);
create policy "links: edicao do modulo na unidade cria" on public.links_cadastro
  for insert to authenticated with check (eclesia.nivel_permissao(unidade_id, eclesia.modulo_do_link(finalidade)) >= 2);
create policy "links: edicao do modulo na unidade altera" on public.links_cadastro
  for update to authenticated
  using (eclesia.nivel_permissao(unidade_id, eclesia.modulo_do_link(finalidade)) >= 2)
  with check (eclesia.nivel_permissao(unidade_id, eclesia.modulo_do_link(finalidade)) >= 2);

grant insert (finalidade) on public.links_cadastro to authenticated;

-- -----------------------------------------------------------------------------
-- Celebrações de batismo
-- -----------------------------------------------------------------------------
create table public.celebracoes_batismo (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  unidade_id uuid not null,
  data date not null check (data >= date '1900-01-01'),
  horario time,
  local text check (local is null or char_length(local) <= 200),
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  situacao text not null default 'agendada' check (situacao in ('agendada', 'realizada', 'cancelada')),
  motivo_cancelamento text check (motivo_cancelamento is null or char_length(motivo_cancelamento) between 5 and 500),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  check (situacao <> 'cancelada' or motivo_cancelamento is not null),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create index celebracoes_batismo_organizacao_idx on public.celebracoes_batismo (organizacao_id, data desc);
create index celebracoes_batismo_unidade_idx on public.celebracoes_batismo (unidade_id);

create function eclesia.validar_celebracao_batismo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'agendada';
    new.motivo_cancelamento := null;
    if not exists (select 1 from public.unidades u where u.id = new.unidade_id and u.situacao = 'ativa') then
      raise exception 'A unidade está inativa.' using errcode = '22023';
    end if;
  else
    if old.situacao <> 'agendada' then
      raise exception 'Celebração realizada ou cancelada não muda.' using errcode = '22023';
    end if;
    if new.unidade_id is distinct from old.unidade_id then
      raise exception 'A unidade da celebração não muda. Cancele e crie outra.' using errcode = '22023';
    end if;
    if new.data is distinct from old.data and exists (
         select 1 from public.inscricoes_batismo i where i.celebracao_id = old.id and i.situacao = 'batizada') then
      raise exception 'Já há batismos registrados nesta celebração; a data não muda.' using errcode = '22023';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.data is distinct from old.data) and new.data > eclesia.hoje() + 730 then
    raise exception 'A data da celebração pode ser de no máximo 2 anos à frente.' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Inscrições de batismo (dados enviados pelo público)
-- -----------------------------------------------------------------------------
create table public.inscricoes_batismo (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  link_id uuid not null,
  unidade_id uuid not null,
  nome text not null check (char_length(trim(nome)) between 3 and 160),
  data_nascimento date not null check (data_nascimento >= date '1900-01-01'),
  cpf text check (cpf is null or eclesia.cpf_valido(cpf)),
  email text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$'),
  relacao_com_igreja text not null check (relacao_com_igreja in ('membro', 'frequenta', 'visitante')),
  mensagem text check (mensagem is null or char_length(mensagem) <= 1000),
  responsavel_nome text check (responsavel_nome is null or char_length(trim(responsavel_nome)) between 3 and 160),
  responsavel_telefone text check (responsavel_telefone is null or responsavel_telefone ~ '^[0-9]{10,13}$'),
  consentimento_em timestamptz not null,
  consentimento_versao text not null check (char_length(consentimento_versao) between 1 and 20),
  consentimento_por text not null check (consentimento_por in ('titular', 'responsavel')),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'recusada', 'batizada', 'desistiu')),
  motivo text check (motivo is null or char_length(motivo) between 5 and 500),
  analisado_por uuid,
  analisado_em timestamptz,
  preparacao_concluida_em date,
  celebracao_id uuid,
  batizado_em date,
  registrado_por uuid,
  registrado_em timestamptz,
  membro_id uuid,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (telefone is not null or email is not null),
  check (situacao not in ('recusada', 'desistiu') or motivo is not null),
  check (situacao <> 'batizada' or (batizado_em is not null and celebracao_id is not null)),
  check (celebracao_id is null or situacao in ('aprovada', 'batizada')),
  check (preparacao_concluida_em is null or situacao in ('aprovada', 'batizada', 'desistiu')),
  check (consentimento_por = 'titular' or (responsavel_nome is not null and responsavel_telefone is not null)),
  foreign key (link_id, organizacao_id) references public.links_cadastro (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (celebracao_id, organizacao_id) references public.celebracoes_batismo (id, organizacao_id),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id)
);
create index inscricoes_batismo_fila_idx on public.inscricoes_batismo (organizacao_id, situacao, criado_em desc);
create index inscricoes_batismo_link_idx on public.inscricoes_batismo (link_id, criado_em);
create index inscricoes_batismo_celebracao_idx on public.inscricoes_batismo (celebracao_id) where celebracao_id is not null;
create index inscricoes_batismo_cpf_idx on public.inscricoes_batismo (organizacao_id, cpf) where cpf is not null;

create trigger celebracoes_batismo_validacao before insert or update on public.celebracoes_batismo
  for each row execute function eclesia.validar_celebracao_batismo();

-- Idade em anos completos numa data.
create function eclesia.idade_em(p_nascimento date, p_data date)
returns integer
language sql
immutable
set search_path = ''
as $$ select extract(year from age(p_data, p_nascimento))::integer $$;

create function eclesia.validar_inscricao_batismo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campos_do_fluxo text[] := array['situacao', 'motivo', 'analisado_por', 'analisado_em', 'preparacao_concluida_em',
    'celebracao_id', 'batizado_em', 'registrado_por', 'registrado_em', 'membro_id', 'atualizado_em', 'atualizado_por'];
begin
  if tg_op = 'INSERT' then
    new.situacao := 'pendente';
    new.motivo := null;
    new.analisado_por := null;
    new.analisado_em := null;
    new.preparacao_concluida_em := null;
    new.celebracao_id := null;
    new.batizado_em := null;
    new.registrado_por := null;
    new.registrado_em := null;
    new.membro_id := null;
    if new.data_nascimento > eclesia.hoje() then
      raise exception 'A data de nascimento não pode ser no futuro.' using errcode = '22023';
    end if;
    -- Menor de idade: dados do responsável e aceite dado por ele.
    if eclesia.idade_em(new.data_nascimento, eclesia.hoje()) < 18 then
      if new.responsavel_nome is null or new.responsavel_telefone is null then
        raise exception 'Para menores de 18 anos, informe o nome e o telefone do responsável.' using errcode = '22023';
      end if;
      new.consentimento_por := 'responsavel';
    else
      new.consentimento_por := 'titular';
    end if;
    return new;
  end if;

  if old.situacao in ('recusada', 'desistiu', 'batizada') then
    raise exception 'Inscrição encerrada não muda.' using errcode = '22023';
  end if;
  if (to_jsonb(new) - v_campos_do_fluxo) is distinct from (to_jsonb(old) - v_campos_do_fluxo) then
    raise exception 'Os dados enviados na inscrição não mudam.' using errcode = '22023';
  end if;
  if old.situacao = 'pendente' and new.situacao not in ('aprovada', 'recusada') then
    raise exception 'A inscrição pendente só pode ser aprovada ou recusada.' using errcode = '22023';
  end if;
  if old.situacao = 'aprovada' and new.situacao not in ('aprovada', 'batizada', 'desistiu') then
    raise exception 'Inscrição aprovada não volta para análise.' using errcode = '22023';
  end if;
  if new.preparacao_concluida_em is not null
     and (new.preparacao_concluida_em > eclesia.hoje() or new.preparacao_concluida_em < (old.criado_em at time zone 'America/Sao_Paulo')::date) then
    raise exception 'A data da preparação precisa estar entre a inscrição e hoje.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger inscricoes_batismo_validacao before insert or update on public.inscricoes_batismo
  for each row execute function eclesia.validar_inscricao_batismo();

-- -----------------------------------------------------------------------------
-- Carimbos, trava de organização, sem exclusão e auditoria
-- -----------------------------------------------------------------------------
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['celebracoes_batismo', 'inscricoes_batismo'] loop
    execute format('create trigger %I before insert or update on public.%I
                      for each row execute function eclesia.carimbar_registro()', v_tabela || '_carimbo', v_tabela);
    execute format('create trigger %I before update on public.%I
                      for each row execute function eclesia.impedir_troca_de_organizacao()', v_tabela || '_trava_organizacao', v_tabela);
    execute format('create trigger %I before delete on public.%I
                      for each row execute function eclesia.impedir_exclusao()', v_tabela || '_sem_exclusao', v_tabela);
  end loop;
end;
$$;

-- Celebrações não têm dado pessoal: auditoria completa. Inscrições: só os campos.
create trigger celebracoes_batismo_auditoria after insert or update or delete on public.celebracoes_batismo
  for each row execute function eclesia.registrar_auditoria();
create trigger inscricoes_batismo_auditoria after insert or update or delete on public.inscricoes_batismo
  for each row execute function eclesia.registrar_auditoria_minima();

-- -----------------------------------------------------------------------------
-- RLS e privilégios
-- -----------------------------------------------------------------------------
alter table public.celebracoes_batismo enable row level security;
alter table public.inscricoes_batismo enable row level security;

create policy "celebracoes: consulta do batismo na unidade le" on public.celebracoes_batismo
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, 'batismo') >= 1);
create policy "celebracoes: edicao do batismo na unidade cria" on public.celebracoes_batismo
  for insert to authenticated with check (eclesia.nivel_permissao(unidade_id, 'batismo') >= 2);
create policy "celebracoes: edicao do batismo na unidade altera" on public.celebracoes_batismo
  for update to authenticated
  using (eclesia.nivel_permissao(unidade_id, 'batismo') >= 2)
  with check (eclesia.nivel_permissao(unidade_id, 'batismo') >= 2);

-- Inscrições têm dados pessoais (inclusive de menores): só edição em diante.
-- Entram e mudam só pelas funções abaixo.
create policy "inscricoes: edicao do batismo na unidade le" on public.inscricoes_batismo
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, 'batismo') >= 2);

grant select on public.celebracoes_batismo to authenticated;
grant insert (organizacao_id, unidade_id, data, horario, local, observacoes) on public.celebracoes_batismo to authenticated;
grant update (data, horario, local, observacoes) on public.celebracoes_batismo to authenticated;

grant select on public.inscricoes_batismo to authenticated;

-- -----------------------------------------------------------------------------
-- Funções públicas (sem login)
-- -----------------------------------------------------------------------------

-- Agora também informa a finalidade, para a página mostrar o formulário certo.
create or replace function public.consultar_link_cadastro(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v record;
begin
  if coalesce(p_codigo, '') !~ '^[0-9a-f]{64}$' then return null; end if;
  select l.titulo, l.finalidade, l.situacao, l.expira_em, l.limite_envios, l.envios,
         o.nome as organizacao, o.situacao as situacao_organizacao, u.nome as unidade, u.situacao as situacao_unidade
  into v
  from public.links_cadastro l
  join public.organizacoes o on o.id = l.organizacao_id
  join public.unidades u on u.id = l.unidade_id
  where l.codigo = p_codigo;
  if not found then return null; end if;

  return jsonb_build_object(
    'titulo', v.titulo,
    'finalidade', v.finalidade,
    'organizacao', v.organizacao,
    'unidade', v.unidade,
    'situacao', case
      when v.situacao <> 'ativo' or v.situacao_unidade <> 'ativa' or v.situacao_organizacao <> 'ativa' then 'indisponivel'
      when v.expira_em <= now() then 'expirado'
      when v.limite_envios is not null and v.envios >= v.limite_envios then 'esgotado'
      else 'aberto'
    end
  );
end;
$$;

-- Trava o link da finalidade pedida e confere se ainda recebe envios.
-- Uso interno das funções de envio.
create function eclesia.travar_link_aberto(p_codigo text, p_finalidade text)
returns public.links_cadastro
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.links_cadastro;
begin
  if coalesce(p_codigo, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Link inválido.' using errcode = 'P0002';
  end if;
  select l.* into v_link
  from public.links_cadastro l
  where l.codigo = p_codigo and l.finalidade = p_finalidade
  for update;
  if v_link.id is null then
    raise exception 'Link inválido.' using errcode = 'P0002';
  end if;
  if v_link.situacao <> 'ativo'
     or v_link.expira_em <= now()
     or (v_link.limite_envios is not null and v_link.envios >= v_link.limite_envios)
     or not exists (select 1 from public.unidades u where u.id = v_link.unidade_id and u.situacao = 'ativa')
     or not exists (select 1 from public.organizacoes o where o.id = v_link.organizacao_id and o.situacao = 'ativa') then
    raise exception 'Este link não está mais recebendo cadastros.' using errcode = 'P0001';
  end if;
  return v_link;
end;
$$;

-- Cadastro de membro: agora só aceita links dessa finalidade.
create or replace function public.enviar_solicitacao_cadastro(p_codigo text, p_dados jsonb, p_consentimento boolean, p_versao_consentimento text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.links_cadastro;
  v_recentes integer;
begin
  if coalesce(p_consentimento, false) is not true then
    raise exception 'É preciso aceitar o uso dos dados para enviar.' using errcode = '22023';
  end if;
  v_link := eclesia.travar_link_aberto(p_codigo, 'cadastro');

  select count(*) into v_recentes
  from public.solicitacoes_cadastro s
  where s.link_id = v_link.id and s.criado_em > now() - interval '1 hour';
  if v_recentes >= 30 then
    raise exception 'Muitos envios em pouco tempo por este link. Tente novamente mais tarde.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_dados, '{}'::jsonb)::text) > 8000 then
    raise exception 'Dados grandes demais.' using errcode = '22023';
  end if;

  insert into public.solicitacoes_cadastro (
    organizacao_id, link_id, unidade_id, nome, data_nascimento, sexo, estado_civil, cpf, email, telefone,
    cep, logradouro, numero, complemento, bairro, cidade, uf, data_batismo, igreja_anterior, mensagem,
    consentimento_em, consentimento_versao
  ) values (
    v_link.organizacao_id, v_link.id, v_link.unidade_id, trim(p_dados ->> 'nome'), (p_dados ->> 'data_nascimento')::date,
    p_dados ->> 'sexo', p_dados ->> 'estado_civil', p_dados ->> 'cpf', lower(p_dados ->> 'email'), p_dados ->> 'telefone',
    p_dados ->> 'cep', p_dados ->> 'logradouro', p_dados ->> 'numero', p_dados ->> 'complemento', p_dados ->> 'bairro',
    p_dados ->> 'cidade', p_dados ->> 'uf', (p_dados ->> 'data_batismo')::date, p_dados ->> 'igreja_anterior',
    p_dados ->> 'mensagem', now(), p_versao_consentimento
  );

  update public.links_cadastro set envios = envios + 1 where id = v_link.id;
end;
$$;

-- Inscrição de batismo pelo link público. Nunca aprova nem cria membro.
create function public.enviar_inscricao_batismo(p_codigo text, p_dados jsonb, p_consentimento boolean, p_versao_consentimento text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.links_cadastro;
  v_recentes integer;
begin
  if coalesce(p_consentimento, false) is not true then
    raise exception 'É preciso aceitar o uso dos dados para enviar.' using errcode = '22023';
  end if;
  v_link := eclesia.travar_link_aberto(p_codigo, 'batismo');

  select count(*) into v_recentes
  from public.inscricoes_batismo i
  where i.link_id = v_link.id and i.criado_em > now() - interval '1 hour';
  if v_recentes >= 30 then
    raise exception 'Muitos envios em pouco tempo por este link. Tente novamente mais tarde.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_dados, '{}'::jsonb)::text) > 8000 then
    raise exception 'Dados grandes demais.' using errcode = '22023';
  end if;

  insert into public.inscricoes_batismo (
    organizacao_id, link_id, unidade_id, nome, data_nascimento, cpf, email, telefone, relacao_com_igreja, mensagem,
    responsavel_nome, responsavel_telefone, consentimento_em, consentimento_versao, consentimento_por
  ) values (
    v_link.organizacao_id, v_link.id, v_link.unidade_id, trim(p_dados ->> 'nome'), (p_dados ->> 'data_nascimento')::date,
    p_dados ->> 'cpf', lower(p_dados ->> 'email'), p_dados ->> 'telefone', p_dados ->> 'relacao_com_igreja', p_dados ->> 'mensagem',
    nullif(trim(coalesce(p_dados ->> 'responsavel_nome', '')), ''), p_dados ->> 'responsavel_telefone',
    now(), p_versao_consentimento, 'titular'  -- o gatilho troca para 'responsavel' quando é menor
  );

  update public.links_cadastro set envios = envios + 1 where id = v_link.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Funções da condução (usuário logado)
-- -----------------------------------------------------------------------------

-- Lê e trava a inscrição, conferindo edição no batismo da unidade dela.
create function eclesia.travar_inscricao(p_inscricao_id uuid)
returns public.inscricoes_batismo
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.inscricoes_batismo;
begin
  select * into v from public.inscricoes_batismo where id = p_inscricao_id for update;
  if v.id is null or eclesia.nivel_permissao(v.unidade_id, 'batismo') < 2 then
    raise exception 'Inscrição não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- Alerta de possíveis duplicados, sem revelar quem é.
create function public.duplicidades_da_inscricao(p_inscricao_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo;
begin
  select * into s from public.inscricoes_batismo where id = p_inscricao_id;
  if s.id is null or eclesia.nivel_permissao(s.unidade_id, 'batismo') < 2 then
    raise exception 'Inscrição não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'cpf_de_membro', s.cpf is not null and exists (
      select 1 from public.membros_dados_pessoais d where d.organizacao_id = s.organizacao_id and d.cpf = s.cpf),
    'nome_e_nascimento_de_membro', exists (
      select 1 from public.membros m join public.membros_dados_pessoais d on d.membro_id = m.id
      where m.organizacao_id = s.organizacao_id and lower(trim(m.nome)) = lower(trim(s.nome)) and d.data_nascimento = s.data_nascimento),
    'membro_ja_batizado', exists (
      select 1 from public.membros m join public.membros_dados_pessoais d on d.membro_id = m.id
      where m.organizacao_id = s.organizacao_id and d.data_batismo is not null
        and ((s.cpf is not null and d.cpf = s.cpf)
             or (lower(trim(m.nome)) = lower(trim(s.nome)) and d.data_nascimento = s.data_nascimento))),
    'outras_inscricoes_abertas', (
      select count(*) from public.inscricoes_batismo o
      where o.organizacao_id = s.organizacao_id and o.id <> s.id and o.situacao in ('pendente', 'aprovada')
        and ((s.cpf is not null and o.cpf = s.cpf)
             or (lower(trim(o.nome)) = lower(trim(s.nome)) and o.data_nascimento = s.data_nascimento)))
  );
end;
$$;

create function public.aprovar_inscricao_batismo(p_inscricao_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
begin
  if s.situacao <> 'pendente' then
    raise exception 'Esta inscrição já foi analisada.' using errcode = '22023';
  end if;
  update public.inscricoes_batismo
  set situacao = 'aprovada', analisado_por = (select auth.uid()), analisado_em = now()
  where id = s.id;
end;
$$;

create function public.recusar_inscricao_batismo(p_inscricao_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if s.situacao <> 'pendente' then
    raise exception 'Esta inscrição já foi analisada.' using errcode = '22023';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe o motivo (5 a 500 caracteres).' using errcode = '22023';
  end if;
  update public.inscricoes_batismo
  set situacao = 'recusada', motivo = v_motivo, analisado_por = (select auth.uid()), analisado_em = now()
  where id = s.id;
end;
$$;

-- Marca (data) ou desmarca (null) a preparação concluída.
create function public.registrar_preparacao_batismo(p_inscricao_id uuid, p_data date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
begin
  if s.situacao <> 'aprovada' then
    raise exception 'Só candidatos aprovados (e ainda não batizados) têm a preparação registrada.' using errcode = '22023';
  end if;
  update public.inscricoes_batismo set preparacao_concluida_em = p_data where id = s.id;
end;
$$;

-- Coloca o candidato numa celebração agendada, ou tira (null).
create function public.agendar_inscricao_batismo(p_inscricao_id uuid, p_celebracao_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
  c public.celebracoes_batismo;
begin
  if s.situacao <> 'aprovada' then
    raise exception 'Só candidatos aprovados podem ser agendados.' using errcode = '22023';
  end if;
  if p_celebracao_id is not null then
    select * into c from public.celebracoes_batismo
    where id = p_celebracao_id and organizacao_id = s.organizacao_id;
    if c.id is null or eclesia.nivel_permissao(c.unidade_id, 'batismo') < 2 then
      raise exception 'Celebração não encontrada ou sem permissão.' using errcode = '42501';
    end if;
    if c.situacao <> 'agendada' then
      raise exception 'A celebração não está mais agendada.' using errcode = '22023';
    end if;
  end if;
  update public.inscricoes_batismo set celebracao_id = p_celebracao_id where id = s.id;
end;
$$;

create function public.desistir_inscricao_batismo(p_inscricao_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if s.situacao <> 'aprovada' then
    raise exception 'Só candidatos aprovados (e ainda não batizados) podem ser marcados como desistência.' using errcode = '22023';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe o motivo (5 a 500 caracteres).' using errcode = '22023';
  end if;
  update public.inscricoes_batismo
  set situacao = 'desistiu', motivo = v_motivo, celebracao_id = null
  where id = s.id;
end;
$$;

-- Registra o batismo realizado na celebração do candidato.
-- p_membro_id: liga a um membro existente (a data vai para a ficha).
-- p_criar_na_unidade: cria o membro nessa unidade com os dados da inscrição.
-- Os dois nulos: só registra o batismo, sem tocar no cadastro de membros.
create function public.registrar_batismo(p_inscricao_id uuid, p_membro_id uuid, p_criar_na_unidade uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.inscricoes_batismo := eclesia.travar_inscricao(p_inscricao_id);
  c public.celebracoes_batismo;
  v_membro uuid;
  v_unidade uuid;
  v_data_atual date;
  v_tem_dados boolean;
begin
  if s.situacao <> 'aprovada' then
    raise exception 'Só candidatos aprovados podem ter o batismo registrado.' using errcode = '22023';
  end if;
  if s.celebracao_id is null then
    raise exception 'Coloque o candidato numa celebração antes de registrar o batismo.' using errcode = '22023';
  end if;
  select * into c from public.celebracoes_batismo where id = s.celebracao_id for update;
  if c.situacao <> 'agendada' then
    raise exception 'A celebração não está mais aberta.' using errcode = '22023';
  end if;
  if c.data > eclesia.hoje() then
    raise exception 'O batismo só pode ser registrado a partir da data da celebração.' using errcode = '22023';
  end if;
  if p_membro_id is not null and p_criar_na_unidade is not null then
    raise exception 'Escolha ligar a um membro existente ou criar um novo, não os dois.' using errcode = '22023';
  end if;

  if p_membro_id is not null then
    select m.unidade_id into v_unidade from public.membros m
    where m.id = p_membro_id and m.organizacao_id = s.organizacao_id
    for update;
    if v_unidade is null or eclesia.nivel_permissao(v_unidade, 'membros') < 2 then
      raise exception 'Membro não encontrado ou sem permissão para alterá-lo.' using errcode = '42501';
    end if;
    select true, d.data_batismo into v_tem_dados, v_data_atual
    from public.membros_dados_pessoais d where d.membro_id = p_membro_id;
    if v_data_atual is not null and v_data_atual <> c.data then
      raise exception 'Este membro já tem outra data de batismo na ficha. Confira a ficha antes de registrar.' using errcode = '22023';
    end if;
    if coalesce(v_tem_dados, false) then
      update public.membros_dados_pessoais set data_batismo = c.data where membro_id = p_membro_id;
    else
      insert into public.membros_dados_pessoais (membro_id, organizacao_id, data_batismo)
      values (p_membro_id, s.organizacao_id, c.data);
    end if;
    v_membro := p_membro_id;
  elsif p_criar_na_unidade is not null then
    if not exists (select 1 from public.unidades u where u.id = p_criar_na_unidade and u.organizacao_id = s.organizacao_id)
       or eclesia.nivel_permissao(p_criar_na_unidade, 'membros') < 2 then
      raise exception 'Sem permissão para cadastrar membros nesta unidade.' using errcode = '42501';
    end if;
    if s.cpf is not null and exists (
         select 1 from public.membros_dados_pessoais d where d.organizacao_id = s.organizacao_id and d.cpf = s.cpf) then
      raise exception 'Já existe um membro com este CPF na organização. Ligue a inscrição a ele.' using errcode = '23505';
    end if;
    insert into public.membros (organizacao_id, unidade_id, nome)
    values (s.organizacao_id, p_criar_na_unidade, trim(s.nome))
    returning id into v_membro;
    insert into public.membros_dados_pessoais (membro_id, organizacao_id, data_nascimento, cpf, email, telefone, data_batismo)
    values (v_membro, s.organizacao_id, s.data_nascimento, s.cpf, s.email, s.telefone, c.data);
  end if;

  update public.inscricoes_batismo
  set situacao = 'batizada', batizado_em = c.data, membro_id = v_membro,
      registrado_por = (select auth.uid()), registrado_em = now()
  where id = s.id;
  return v_membro;
end;
$$;

-- Encerra a celebração (a partir da data). Quem ficou sem registro volta a
-- aguardar uma próxima celebração.
create function public.encerrar_celebracao_batismo(p_celebracao_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.celebracoes_batismo;
begin
  select * into c from public.celebracoes_batismo where id = p_celebracao_id for update;
  if c.id is null or eclesia.nivel_permissao(c.unidade_id, 'batismo') < 2 then
    raise exception 'Celebração não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  if c.situacao <> 'agendada' then
    raise exception 'A celebração já foi encerrada ou cancelada.' using errcode = '22023';
  end if;
  if c.data > eclesia.hoje() then
    raise exception 'A celebração só pode ser encerrada a partir da data dela.' using errcode = '22023';
  end if;
  update public.inscricoes_batismo set celebracao_id = null where celebracao_id = c.id and situacao = 'aprovada';
  update public.celebracoes_batismo set situacao = 'realizada' where id = c.id;
end;
$$;

-- Cancela a celebração (sem batismos registrados). Os candidatos voltam a aguardar.
create function public.cancelar_celebracao_batismo(p_celebracao_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.celebracoes_batismo;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into c from public.celebracoes_batismo where id = p_celebracao_id for update;
  if c.id is null or eclesia.nivel_permissao(c.unidade_id, 'batismo') < 2 then
    raise exception 'Celebração não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  if c.situacao <> 'agendada' then
    raise exception 'A celebração já foi encerrada ou cancelada.' using errcode = '22023';
  end if;
  if exists (select 1 from public.inscricoes_batismo i where i.celebracao_id = c.id and i.situacao = 'batizada') then
    raise exception 'Já há batismos registrados nesta celebração; encerre-a em vez de cancelar.' using errcode = '22023';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe o motivo do cancelamento (5 a 500 caracteres).' using errcode = '22023';
  end if;
  update public.inscricoes_batismo set celebracao_id = null where celebracao_id = c.id and situacao = 'aprovada';
  update public.celebracoes_batismo set situacao = 'cancelada', motivo_cancelamento = v_motivo where id = c.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  eclesia.hoje(),
  eclesia.modulo_do_link(text),
  eclesia.idade_em(date, date),
  eclesia.travar_link_aberto(text, text),
  eclesia.travar_inscricao(uuid),
  eclesia.validar_celebracao_batismo(),
  eclesia.validar_inscricao_batismo(),
  public.enviar_inscricao_batismo(text, jsonb, boolean, text),
  public.duplicidades_da_inscricao(uuid),
  public.aprovar_inscricao_batismo(uuid),
  public.recusar_inscricao_batismo(uuid, text),
  public.registrar_preparacao_batismo(uuid, date),
  public.agendar_inscricao_batismo(uuid, uuid),
  public.desistir_inscricao_batismo(uuid, text),
  public.registrar_batismo(uuid, uuid, uuid),
  public.encerrar_celebracao_batismo(uuid),
  public.cancelar_celebracao_batismo(uuid, text)
from public;

-- As políticas de links e os gatilhos chamam estas auxiliares como o usuário logado.
grant execute on function eclesia.hoje(), eclesia.modulo_do_link(text) to authenticated;

-- Aberta ao público (sem login): exige o código de um link de batismo.
grant execute on function public.enviar_inscricao_batismo(text, jsonb, boolean, text) to anon, authenticated;

grant execute on function
  public.duplicidades_da_inscricao(uuid),
  public.aprovar_inscricao_batismo(uuid),
  public.recusar_inscricao_batismo(uuid, text),
  public.registrar_preparacao_batismo(uuid, date),
  public.agendar_inscricao_batismo(uuid, uuid),
  public.desistir_inscricao_batismo(uuid, text),
  public.registrar_batismo(uuid, uuid, uuid),
  public.encerrar_celebracao_batismo(uuid),
  public.cancelar_celebracao_batismo(uuid, text)
to authenticated;
