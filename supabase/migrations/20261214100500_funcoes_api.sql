-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 6/6: funções da API (RPC)
--
-- Operações que envolvem várias tabelas ou regras de hierarquia ficam em funções
-- do banco, numa única transação, e conferem de novo quem está logado:
--   criar_organizacao             (administrador da plataforma)
--   alterar_situacao_organizacao  (administrador da plataforma)
--   criar_convite / cancelar_convite
--   consultar_convite / aceitar_convite
--   alterar_vinculo               (administrador da organização)
--   minhas_permissoes             (nível por módulo, para montar o menu)
--   minhas_igrejas_administradas, minhas_unidades_com_nivel (telas)
-- =============================================================================

-- Gera o convite e devolve o token (só o hash fica guardado). Uso interno.
create function eclesia.gerar_convite(
  p_organizacao_id uuid,
  p_email text,
  p_papel text,
  p_igrejas uuid[],
  p_unidades uuid[]
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.convites set situacao = 'cancelado'
  where organizacao_id = p_organizacao_id and email = p_email and situacao = 'pendente';

  insert into public.convites (organizacao_id, email, papel, igrejas, unidades, token_hash, expira_em)
  values (
    p_organizacao_id, p_email, p_papel,
    coalesce(p_igrejas, '{}'), coalesce(p_unidades, '{}'),
    encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    now() + interval '7 days'
  );
  return v_token;
end;
$$;

create function eclesia.email_normalizado(p_email text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := lower(trim(coalesce(p_email, '')));
begin
  if v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v) > 254 then
    raise exception 'E-mail inválido.' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- -----------------------------------------------------------------------------
-- Administrador da plataforma: cria a organização e o convite do primeiro
-- administrador. Devolve { organizacao_id, token }.
-- -----------------------------------------------------------------------------
create function public.criar_organizacao(p_nome text, p_tipo text, p_email_admin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_token text;
  v_email text := eclesia.email_normalizado(p_email_admin);
begin
  if not eclesia.eh_admin_plataforma() then
    raise exception 'Apenas o administrador da plataforma pode criar organizações.' using errcode = '42501';
  end if;

  insert into public.organizacoes (nome, tipo) values (trim(p_nome), p_tipo) returning id into v_id;
  v_token := eclesia.gerar_convite(v_id, v_email, 'admin_organizacao', '{}', '{}');
  return jsonb_build_object('organizacao_id', v_id, 'token', v_token);
end;
$$;

create function public.alterar_situacao_organizacao(p_organizacao_id uuid, p_situacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not eclesia.eh_admin_plataforma() then
    raise exception 'Apenas o administrador da plataforma pode alterar a situação.' using errcode = '42501';
  end if;
  update public.organizacoes set situacao = p_situacao where id = p_organizacao_id;
  if not found then
    raise exception 'Organização não encontrada.' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Convites
-- -----------------------------------------------------------------------------
create function public.criar_convite(
  p_organizacao_id uuid,
  p_email text,
  p_papel text,
  p_igrejas uuid[] default '{}',
  p_unidades uuid[] default '{}'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := eclesia.email_normalizado(p_email);
  v_igrejas uuid[] := array(select distinct x from unnest(coalesce(p_igrejas, '{}')) x);
  v_unidades uuid[] := array(select distinct x from unnest(coalesce(p_unidades, '{}')) x);
  v_admin_org boolean := eclesia.eh_admin_organizacao(p_organizacao_id);
  v_hierarquia int;
begin
  select p.hierarquia into v_hierarquia from public.papeis p where p.codigo = p_papel;
  if v_hierarquia is null then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;

  if p_papel = 'admin_organizacao' then
    if not v_admin_org then
      raise exception 'Apenas o administrador da organização pode convidar outro administrador.' using errcode = '42501';
    end if;
    v_igrejas := '{}';
    v_unidades := '{}';
  else
    if cardinality(v_igrejas) + cardinality(v_unidades) = 0 then
      raise exception 'Informe ao menos uma igreja ou unidade.' using errcode = '22023';
    end if;
    if not v_admin_org then
      if v_hierarquia <= (select p.hierarquia from public.papeis p where p.codigo = 'admin_igreja') then
        raise exception 'Você não pode conceder um papel igual ou superior ao seu.' using errcode = '42501';
      end if;
      if exists (select 1 from unnest(v_igrejas) g where g not in (select eclesia.igrejas_administradas()))
         or exists (
           select 1 from public.unidades u
           where u.id = any (v_unidades) and u.igreja_id not in (select eclesia.igrejas_administradas())
         ) then
        raise exception 'Você só pode convidar para igrejas que administra.' using errcode = '42501';
      end if;
    end if;
    -- Todos os alvos precisam ser da organização.
    if (select count(*) from public.igrejas i where i.id = any (v_igrejas) and i.organizacao_id = p_organizacao_id) <> cardinality(v_igrejas)
       or (select count(*) from public.unidades u where u.id = any (v_unidades) and u.organizacao_id = p_organizacao_id) <> cardinality(v_unidades) then
      raise exception 'Igreja ou unidade não pertence à organização.' using errcode = '22023';
    end if;
  end if;

  if exists (
    select 1 from public.organizacao_usuarios ou
    join public.perfis pf on pf.id = ou.usuario_id
    where ou.organizacao_id = p_organizacao_id and pf.email = v_email
  ) then
    raise exception 'Este e-mail já participa da organização.' using errcode = '23505';
  end if;

  return eclesia.gerar_convite(p_organizacao_id, v_email, p_papel, v_igrejas, v_unidades);
end;
$$;

create function public.cancelar_convite(p_convite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_convite public.convites%rowtype;
begin
  select * into v_convite from public.convites where id = p_convite_id for update;
  if v_convite.id is null
     or not (eclesia.eh_admin_organizacao(v_convite.organizacao_id) or v_convite.criado_por = (select auth.uid())) then
    raise exception 'Convite não encontrado.' using errcode = 'P0002';
  end if;
  if v_convite.situacao <> 'pendente' then
    raise exception 'Este convite não está mais pendente.' using errcode = '22023';
  end if;
  update public.convites set situacao = 'cancelado' where id = p_convite_id;
end;
$$;

-- Dados para a tela do convite (sem revelar o e-mail completo).
create function public.consultar_convite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v record;
  v_email_usuario text;
begin
  if (select auth.uid()) is null then
    raise exception 'Faça login para ver o convite.' using errcode = '42501';
  end if;

  select c.situacao, c.expira_em, c.email, o.nome as organizacao, o.situacao as situacao_organizacao, p.nome as papel
  into v
  from public.convites c
  join public.organizacoes o on o.id = c.organizacao_id
  join public.papeis p on p.codigo = c.papel
  where c.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then return null; end if;

  select lower(u.email) into v_email_usuario from auth.users u where u.id = (select auth.uid());

  return jsonb_build_object(
    'organizacao', v.organizacao,
    'papel', v.papel,
    'email_mascarado', left(v.email, 2) || '***@' || split_part(v.email, '@', 2),
    'valido', v.situacao = 'pendente' and v.expira_em > now() and v.situacao_organizacao = 'ativa',
    'situacao', case
      when v.situacao <> 'pendente' then v.situacao
      when v.expira_em <= now() then 'expirado'
      when v.situacao_organizacao <> 'ativa' then 'organizacao_suspensa'
      else 'pendente'
    end,
    'email_confere', v.email = v_email_usuario
  );
end;
$$;

create function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := (select auth.uid());
  v_email text;
  v_convite public.convites%rowtype;
  v_vinculo uuid;
begin
  if v_usuario is null then
    raise exception 'Faça login para aceitar o convite.' using errcode = '42501';
  end if;

  select * into v_convite from public.convites
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;
  if v_convite.id is null then
    raise exception 'Convite não encontrado.' using errcode = 'P0002';
  end if;
  if v_convite.situacao <> 'pendente' or v_convite.expira_em <= now() then
    raise exception 'Este convite não é mais válido.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizacoes o where o.id = v_convite.organizacao_id and o.situacao = 'ativa') then
    raise exception 'A organização deste convite está suspensa.' using errcode = '22023';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_usuario;
  if v_email is distinct from v_convite.email then
    raise exception 'Este convite foi enviado para outro e-mail.' using errcode = '42501';
  end if;

  if exists (select 1 from public.organizacao_usuarios ou
             where ou.organizacao_id = v_convite.organizacao_id and ou.usuario_id = v_usuario) then
    raise exception 'Você já participa desta organização.' using errcode = '23505';
  end if;

  insert into public.organizacao_usuarios (organizacao_id, usuario_id, papel)
  values (v_convite.organizacao_id, v_usuario, v_convite.papel)
  returning id into v_vinculo;

  insert into public.acessos_usuario (organizacao_id, vinculo_id, igreja_id)
  select v_convite.organizacao_id, v_vinculo, i.id
  from public.igrejas i
  where i.id = any (v_convite.igrejas) and i.organizacao_id = v_convite.organizacao_id;

  insert into public.acessos_usuario (organizacao_id, vinculo_id, unidade_id)
  select v_convite.organizacao_id, v_vinculo, u.id
  from public.unidades u
  where u.id = any (v_convite.unidades) and u.organizacao_id = v_convite.organizacao_id;

  update public.convites
  set situacao = 'aceito', aceito_por = v_usuario, aceito_em = now()
  where id = v_convite.id;

  return v_convite.organizacao_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Vínculos: papel padrão e situação (administrador da organização).
-- A organização nunca fica sem um administrador ativo.
-- -----------------------------------------------------------------------------
create function public.alterar_vinculo(p_vinculo_id uuid, p_papel text, p_situacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organizacao uuid;
begin
  select ou.organizacao_id into v_organizacao from public.organizacao_usuarios ou where ou.id = p_vinculo_id for update;
  if v_organizacao is null or not eclesia.eh_admin_organizacao(v_organizacao) then
    raise exception 'Vínculo não encontrado.' using errcode = 'P0002';
  end if;

  update public.organizacao_usuarios set papel = p_papel, situacao = p_situacao where id = p_vinculo_id;

  if not exists (
    select 1 from public.organizacao_usuarios ou
    where ou.organizacao_id = v_organizacao and ou.papel = 'admin_organizacao' and ou.situacao = 'ativo'
  ) then
    raise exception 'A organização precisa de pelo menos um administrador ativo.' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Maior nível do usuário logado em cada módulo, considerando todas as unidades
-- a que tem acesso na organização. Serve para o menu; cada tela confere de novo.
-- -----------------------------------------------------------------------------
create function public.minhas_permissoes(p_organizacao_id uuid)
returns table (modulo text, nivel smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select m.codigo,
    case
      when eclesia.eh_admin_organizacao(p_organizacao_id) then 3::smallint
      else coalesce((
        select max(eclesia.nivel_permissao(u.id, m.codigo))
        from public.unidades u
        where u.organizacao_id = p_organizacao_id
          and u.id in (select eclesia.unidades_acessiveis())
      ), 0::smallint)
    end
  from public.modulos m
  order by m.ordem;
$$;

-- Igrejas da organização que o usuário logado administra (pode criar unidades).
create function public.minhas_igrejas_administradas(p_organizacao_id uuid)
returns table (igreja_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id
  from public.igrejas i
  where i.organizacao_id = p_organizacao_id
    and i.id in (select eclesia.igrejas_administradas());
$$;

-- Unidades da organização em que o usuário logado tem pelo menos o nível pedido no módulo.
create function public.minhas_unidades_com_nivel(p_organizacao_id uuid, p_modulo text, p_nivel_minimo int)
returns table (unidade_id uuid, nivel smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.nivel
  from (
    select u.id, eclesia.nivel_permissao(u.id, p_modulo) as nivel
    from public.unidades u
    where u.organizacao_id = p_organizacao_id
      and eclesia.acessa_unidade(u.organizacao_id, u.igreja_id, u.id)
  ) x
  where x.nivel >= p_nivel_minimo;
$$;

revoke all on function eclesia.gerar_convite(uuid, text, text, uuid[], uuid[]) from public;
revoke all on function eclesia.email_normalizado(text) from public;

revoke all on function
  public.criar_organizacao(text, text, text),
  public.alterar_situacao_organizacao(uuid, text),
  public.criar_convite(uuid, text, text, uuid[], uuid[]),
  public.cancelar_convite(uuid),
  public.consultar_convite(text),
  public.aceitar_convite(text),
  public.alterar_vinculo(uuid, text, text),
  public.minhas_permissoes(uuid),
  public.minhas_igrejas_administradas(uuid),
  public.minhas_unidades_com_nivel(uuid, text, int)
from public, anon;

grant execute on function
  public.criar_organizacao(text, text, text),
  public.alterar_situacao_organizacao(uuid, text),
  public.criar_convite(uuid, text, text, uuid[], uuid[]),
  public.cancelar_convite(uuid),
  public.consultar_convite(text),
  public.aceitar_convite(text),
  public.alterar_vinculo(uuid, text, text),
  public.minhas_permissoes(uuid),
  public.minhas_igrejas_administradas(uuid),
  public.minhas_unidades_com_nivel(uuid, text, int)
to authenticated;
