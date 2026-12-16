-- =============================================================================
-- Eclésia Gestão — Fase 4 — Migration 9: secretaria digital
--
-- Links públicos para pessoas pedirem o cadastro como membro. Cada envio vira
-- uma SOLICITAÇÃO pendente; só vira membro quando alguém com permissão aprova
-- (regra fundamental: solicitação pública nunca vira membro automaticamente).
--
-- Decisões com o Carlos (16/12/2026):
-- - Link com data de expiração obrigatória (no máximo 1 ano) e limite opcional
--   de envios; pode ser desativado a qualquer momento (desativado não volta).
-- - CPF ou e-mail já existentes: a solicitação é aceita sem revelar nada ao
--   público; quem analisa vê o alerta e não consegue aprovar CPF já cadastrado.
-- - O formulário pede os mesmos dados do cadastro interno, mais o aceite
--   obrigatório do uso dos dados (LGPD), registrado com data e versão do texto.
--
-- Acesso público (sem login): só por duas funções, consultar_link_cadastro e
-- enviar_solicitacao_cadastro, que exigem o código do link (64 caracteres
-- aleatórios). O público não lê nenhuma tabela. Proteção contra abuso: link
-- válido, limite de envios do link e no máximo 30 envios por hora por link.
--
-- Permissões (módulo "secretaria", na unidade do link):
-- - Consulta (1): vê os links.
-- - Edição (2): cria e desativa links, vê e analisa as solicitações.
--   Aprovar também exige edição no módulo de membros na unidade escolhida.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Links de cadastro
-- -----------------------------------------------------------------------------
create table public.links_cadastro (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  unidade_id uuid not null,
  titulo text not null check (char_length(trim(titulo)) between 3 and 120),
  codigo text not null unique check (codigo ~ '^[0-9a-f]{64}$'),
  expira_em timestamptz not null,
  limite_envios integer check (limite_envios is null or limite_envios between 1 and 10000),
  envios integer not null default 0 check (envios >= 0),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'desativado')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create index links_cadastro_unidade_idx on public.links_cadastro (unidade_id);
create index links_cadastro_organizacao_idx on public.links_cadastro (organizacao_id, criado_em desc);

create function eclesia.validar_link_cadastro()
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
    if new.codigo is distinct from old.codigo or new.unidade_id is distinct from old.unidade_id then
      raise exception 'O código e a unidade do link não mudam. Crie outro link.' using errcode = '22023';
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
create trigger links_cadastro_validacao before insert or update on public.links_cadastro
  for each row execute function eclesia.validar_link_cadastro();

-- -----------------------------------------------------------------------------
-- Solicitações de cadastro (dados enviados pelo público)
-- -----------------------------------------------------------------------------
create table public.solicitacoes_cadastro (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  link_id uuid not null,
  unidade_id uuid not null,
  nome text not null check (char_length(trim(nome)) between 3 and 160),
  data_nascimento date check (data_nascimento is null or data_nascimento >= date '1900-01-01'),
  sexo text check (sexo is null or sexo in ('feminino', 'masculino')),
  estado_civil text check (estado_civil is null or estado_civil in ('solteiro', 'casado', 'uniao_estavel', 'separado', 'divorciado', 'viuvo')),
  cpf text check (cpf is null or eclesia.cpf_valido(cpf)),
  email text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$'),
  cep text check (cep is null or cep ~ '^[0-9]{8}$'),
  logradouro text check (logradouro is null or char_length(logradouro) <= 200),
  numero text check (numero is null or char_length(numero) <= 20),
  complemento text check (complemento is null or char_length(complemento) <= 100),
  bairro text check (bairro is null or char_length(bairro) <= 100),
  cidade text check (cidade is null or char_length(cidade) <= 100),
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  data_batismo date check (data_batismo is null or data_batismo >= date '1900-01-01'),
  igreja_anterior text check (igreja_anterior is null or char_length(igreja_anterior) <= 160),
  mensagem text check (mensagem is null or char_length(mensagem) <= 1000),
  consentimento_em timestamptz not null,
  consentimento_versao text not null check (char_length(consentimento_versao) between 1 and 20),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'recusada')),
  motivo_recusa text check (motivo_recusa is null or char_length(motivo_recusa) between 5 and 500),
  analisado_por uuid,
  analisado_em timestamptz,
  membro_id uuid,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (data_batismo is null or data_nascimento is null or data_batismo >= data_nascimento),
  check (situacao <> 'recusada' or motivo_recusa is not null),
  check (situacao <> 'aprovada' or membro_id is not null),
  foreign key (link_id, organizacao_id) references public.links_cadastro (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id)
);
create index solicitacoes_cadastro_fila_idx on public.solicitacoes_cadastro (organizacao_id, situacao, criado_em desc);
create index solicitacoes_cadastro_link_idx on public.solicitacoes_cadastro (link_id, criado_em);
create index solicitacoes_cadastro_cpf_idx on public.solicitacoes_cadastro (organizacao_id, cpf) where cpf is not null;
create index solicitacoes_cadastro_email_idx on public.solicitacoes_cadastro (organizacao_id, lower(email)) where email is not null;
create index membros_dados_pessoais_email_idx on public.membros_dados_pessoais (organizacao_id, lower(email)) where email is not null;

create function eclesia.validar_solicitacao_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'pendente';
    new.motivo_recusa := null;
    new.analisado_por := null;
    new.analisado_em := null;
    new.membro_id := null;
  else
    if old.situacao <> 'pendente' then
      raise exception 'Solicitação já analisada não muda.' using errcode = '22023';
    end if;
    if new.situacao = 'pendente' then
      raise exception 'A solicitação só sai de pendente ao ser aprovada ou recusada.' using errcode = '22023';
    end if;
    -- Ao analisar, só mudam os campos da análise.
    if (to_jsonb(new) - array['situacao', 'motivo_recusa', 'analisado_por', 'analisado_em', 'membro_id', 'atualizado_em', 'atualizado_por'])
       is distinct from
       (to_jsonb(old) - array['situacao', 'motivo_recusa', 'analisado_por', 'analisado_em', 'membro_id', 'atualizado_em', 'atualizado_por']) then
      raise exception 'Os dados enviados não mudam; complete o cadastro no membro depois de aprovar.' using errcode = '22023';
    end if;
  end if;
  if new.data_nascimento > current_date or new.data_batismo > current_date then
    raise exception 'Datas de nascimento e de batismo não podem ser no futuro.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger solicitacoes_cadastro_validacao before insert or update on public.solicitacoes_cadastro
  for each row execute function eclesia.validar_solicitacao_cadastro();

-- -----------------------------------------------------------------------------
-- Carimbos, trava de organização, sem exclusão e auditoria
-- -----------------------------------------------------------------------------
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['links_cadastro', 'solicitacoes_cadastro'] loop
    execute format('create trigger %I before insert or update on public.%I
                      for each row execute function eclesia.carimbar_registro()', v_tabela || '_carimbo', v_tabela);
    execute format('create trigger %I before update on public.%I
                      for each row execute function eclesia.impedir_troca_de_organizacao()', v_tabela || '_trava_organizacao', v_tabela);
    execute format('create trigger %I before delete on public.%I
                      for each row execute function eclesia.impedir_exclusao()', v_tabela || '_sem_exclusao', v_tabela);
  end loop;
end;
$$;

-- Links não têm dado pessoal: auditoria completa. Solicitações: só os campos.
create trigger links_cadastro_auditoria after insert or update or delete on public.links_cadastro
  for each row execute function eclesia.registrar_auditoria();
create trigger solicitacoes_cadastro_auditoria after insert or update or delete on public.solicitacoes_cadastro
  for each row execute function eclesia.registrar_auditoria_minima();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.links_cadastro enable row level security;
alter table public.solicitacoes_cadastro enable row level security;

create policy "links: consulta da secretaria na unidade le" on public.links_cadastro
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, 'secretaria') >= 1);
create policy "links: edicao da secretaria na unidade cria" on public.links_cadastro
  for insert to authenticated with check (eclesia.nivel_permissao(unidade_id, 'secretaria') >= 2);
create policy "links: edicao da secretaria na unidade altera" on public.links_cadastro
  for update to authenticated
  using (eclesia.nivel_permissao(unidade_id, 'secretaria') >= 2)
  with check (eclesia.nivel_permissao(unidade_id, 'secretaria') >= 2);

-- Solicitações têm dados pessoais: só edição em diante. Entram e mudam só pelas funções abaixo.
create policy "solicitacoes: edicao da secretaria na unidade le" on public.solicitacoes_cadastro
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, 'secretaria') >= 2);

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos, por coluna)
-- -----------------------------------------------------------------------------
grant select on public.links_cadastro to authenticated;
grant insert (organizacao_id, unidade_id, titulo, expira_em, limite_envios) on public.links_cadastro to authenticated;
grant update (titulo, expira_em, limite_envios, situacao) on public.links_cadastro to authenticated;

grant select on public.solicitacoes_cadastro to authenticated;

-- -----------------------------------------------------------------------------
-- Funções públicas (sem login)
-- -----------------------------------------------------------------------------

-- Dados mínimos para mostrar o formulário. Código inexistente → null.
create function public.consultar_link_cadastro(p_codigo text)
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
  select l.titulo, l.situacao, l.expira_em, l.limite_envios, l.envios,
         o.nome as organizacao, o.situacao as situacao_organizacao, u.nome as unidade, u.situacao as situacao_unidade
  into v
  from public.links_cadastro l
  join public.organizacoes o on o.id = l.organizacao_id
  join public.unidades u on u.id = l.unidade_id
  where l.codigo = p_codigo;
  if not found then return null; end if;

  return jsonb_build_object(
    'titulo', v.titulo,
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

-- Recebe o envio do formulário público. Nunca cria membro.
create function public.enviar_solicitacao_cadastro(p_codigo text, p_dados jsonb, p_consentimento boolean, p_versao_consentimento text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link record;
  v_recentes integer;
  v_texto text;
begin
  if coalesce(p_consentimento, false) is not true then
    raise exception 'É preciso aceitar o uso dos dados para enviar.' using errcode = '22023';
  end if;
  if coalesce(p_codigo, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Link inválido.' using errcode = 'P0002';
  end if;

  -- Trava o link para contar os envios sem disputa.
  select l.id, l.organizacao_id, l.unidade_id, l.situacao, l.expira_em, l.limite_envios, l.envios,
         o.situacao as situacao_organizacao, u.situacao as situacao_unidade
  into v_link
  from public.links_cadastro l
  join public.organizacoes o on o.id = l.organizacao_id
  join public.unidades u on u.id = l.unidade_id
  where l.codigo = p_codigo
  for update of l;
  if not found then
    raise exception 'Link inválido.' using errcode = 'P0002';
  end if;
  if v_link.situacao <> 'ativo' or v_link.situacao_unidade <> 'ativa' or v_link.situacao_organizacao <> 'ativa'
     or v_link.expira_em <= now()
     or (v_link.limite_envios is not null and v_link.envios >= v_link.limite_envios) then
    raise exception 'Este link não está mais recebendo cadastros.' using errcode = 'P0001';
  end if;

  select count(*) into v_recentes
  from public.solicitacoes_cadastro s
  where s.link_id = v_link.id and s.criado_em > now() - interval '1 hour';
  if v_recentes >= 30 then
    raise exception 'Muitos envios em pouco tempo por este link. Tente novamente mais tarde.' using errcode = 'P0001';
  end if;

  v_texto := coalesce(p_dados, '{}'::jsonb)::text;
  if char_length(v_texto) > 8000 then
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

-- -----------------------------------------------------------------------------
-- Funções da análise (usuário logado)
-- -----------------------------------------------------------------------------

-- Alerta de possíveis duplicados, sem revelar quem é (o analista pode não ter
-- acesso à unidade do membro já existente).
create function public.duplicidades_da_solicitacao(p_solicitacao_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.solicitacoes_cadastro where id = p_solicitacao_id;
  if s.id is null or eclesia.nivel_permissao(s.unidade_id, 'secretaria') < 2 then
    raise exception 'Solicitação não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'cpf_de_membro', s.cpf is not null and exists (
      select 1 from public.membros_dados_pessoais d where d.organizacao_id = s.organizacao_id and d.cpf = s.cpf),
    'email_de_membro', s.email is not null and exists (
      select 1 from public.membros_dados_pessoais d where d.organizacao_id = s.organizacao_id and lower(d.email) = lower(s.email)),
    'nome_e_nascimento_de_membro', s.data_nascimento is not null and exists (
      select 1 from public.membros m join public.membros_dados_pessoais d on d.membro_id = m.id
      where m.organizacao_id = s.organizacao_id and lower(trim(m.nome)) = lower(trim(s.nome)) and d.data_nascimento = s.data_nascimento),
    'outras_solicitacoes_pendentes', (
      select count(*) from public.solicitacoes_cadastro o
      where o.organizacao_id = s.organizacao_id and o.id <> s.id and o.situacao = 'pendente'
        and ((s.cpf is not null and o.cpf = s.cpf) or (s.email is not null and lower(o.email) = lower(s.email))))
  );
end;
$$;

-- Aprova: cria o membro (na unidade da solicitação ou em outra da organização
-- em que o usuário edita membros) e liga a solicitação a ele.
create function public.aprovar_solicitacao_cadastro(p_solicitacao_id uuid, p_unidade_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  v_unidade uuid;
  v_membro uuid;
begin
  select * into s from public.solicitacoes_cadastro where id = p_solicitacao_id for update;
  if s.id is null or eclesia.nivel_permissao(s.unidade_id, 'secretaria') < 2 then
    raise exception 'Solicitação não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  if s.situacao <> 'pendente' then
    raise exception 'Esta solicitação já foi analisada.' using errcode = '22023';
  end if;
  v_unidade := coalesce(p_unidade_id, s.unidade_id);
  if not exists (select 1 from public.unidades u where u.id = v_unidade and u.organizacao_id = s.organizacao_id)
     or eclesia.nivel_permissao(v_unidade, 'membros') < 2 then
    raise exception 'Sem permissão para cadastrar membros nesta unidade.' using errcode = '42501';
  end if;
  if s.cpf is not null and exists (
       select 1 from public.membros_dados_pessoais d where d.organizacao_id = s.organizacao_id and d.cpf = s.cpf) then
    raise exception 'Já existe um membro com este CPF na organização.' using errcode = '23505';
  end if;

  insert into public.membros (organizacao_id, unidade_id, nome)
  values (s.organizacao_id, v_unidade, trim(s.nome))
  returning id into v_membro;

  insert into public.membros_dados_pessoais (
    membro_id, organizacao_id, data_nascimento, sexo, estado_civil, cpf, email, telefone, cep, logradouro, numero,
    complemento, bairro, cidade, uf, data_batismo, igreja_anterior
  ) values (
    v_membro, s.organizacao_id, s.data_nascimento, s.sexo, s.estado_civil, s.cpf, s.email, s.telefone, s.cep, s.logradouro,
    s.numero, s.complemento, s.bairro, s.cidade, s.uf, s.data_batismo, s.igreja_anterior
  );

  update public.solicitacoes_cadastro
  set situacao = 'aprovada', membro_id = v_membro, analisado_por = (select auth.uid()), analisado_em = now()
  where id = s.id;
  return v_membro;
end;
$$;

create function public.recusar_solicitacao_cadastro(p_solicitacao_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into s from public.solicitacoes_cadastro where id = p_solicitacao_id for update;
  if s.id is null or eclesia.nivel_permissao(s.unidade_id, 'secretaria') < 2 then
    raise exception 'Solicitação não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  if s.situacao <> 'pendente' then
    raise exception 'Esta solicitação já foi analisada.' using errcode = '22023';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe o motivo da recusa (5 a 500 caracteres).' using errcode = '22023';
  end if;
  update public.solicitacoes_cadastro
  set situacao = 'recusada', motivo_recusa = v_motivo, analisado_por = (select auth.uid()), analisado_em = now()
  where id = s.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  public.consultar_link_cadastro(text),
  public.enviar_solicitacao_cadastro(text, jsonb, boolean, text),
  public.duplicidades_da_solicitacao(uuid),
  public.aprovar_solicitacao_cadastro(uuid, uuid),
  public.recusar_solicitacao_cadastro(uuid, text),
  eclesia.validar_link_cadastro(),
  eclesia.validar_solicitacao_cadastro()
from public;

-- Únicas funções abertas ao público (sem login): exigem o código do link.
grant execute on function
  public.consultar_link_cadastro(text),
  public.enviar_solicitacao_cadastro(text, jsonb, boolean, text)
to anon, authenticated;

grant execute on function
  public.duplicidades_da_solicitacao(uuid),
  public.aprovar_solicitacao_cadastro(uuid, uuid),
  public.recusar_solicitacao_cadastro(uuid, text)
to authenticated;
