-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 4/6: funções de segurança, RLS e privilégios
--
-- Regras:
-- - Toda tabela do schema public tem RLS ligada; "anon" não recebe nenhum privilégio.
-- - Funções auxiliares ficam no schema privado "eclesia", com security definer
--   (leem vínculos sem recursão de RLS), search_path vazio e nomes qualificados.
-- - A identidade vem só de auth.uid() (token validado pelo Supabase), nunca de
--   parâmetros enviados pelo navegador.
-- - O administrador da plataforma vê apenas o cadastro básico das organizações.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

create function eclesia.eh_admin_plataforma()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.administradores_plataforma a
    where a.usuario_id = (select auth.uid()) and a.ativo
  );
$$;

-- Papel padrão do usuário logado na organização (null = sem vínculo ativo
-- ou organização suspensa).
create function eclesia.papel_na_organizacao(p_organizacao_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ou.papel
  from public.organizacao_usuarios ou
  join public.organizacoes o on o.id = ou.organizacao_id
  where ou.organizacao_id = p_organizacao_id
    and ou.usuario_id = (select auth.uid())
    and ou.situacao = 'ativo'
    and o.situacao = 'ativa';
$$;

create function eclesia.eh_membro(p_organizacao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select eclesia.papel_na_organizacao(p_organizacao_id) is not null;
$$;

create function eclesia.eh_admin_organizacao(p_organizacao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(eclesia.papel_na_organizacao(p_organizacao_id) = 'admin_organizacao', false);
$$;

-- Vínculos ativos do usuário logado em organizações ativas.
create function eclesia.meus_vinculos()
returns table (vinculo_id uuid, organizacao_id uuid, papel text)
language sql
stable
security definer
set search_path = ''
as $$
  select ou.id, ou.organizacao_id, ou.papel
  from public.organizacao_usuarios ou
  join public.organizacoes o on o.id = ou.organizacao_id
  where ou.usuario_id = (select auth.uid())
    and ou.situacao = 'ativo'
    and o.situacao = 'ativa';
$$;

-- O usuário logado acessa a unidade? Todas da organização (administrador da
-- organização) ou as cobertas por um acesso (igreja inteira ou a unidade).
-- Recebe os dados da linha (e não só o id) para funcionar também na linha que
-- está sendo inserida, que ainda não aparece numa consulta à tabela.
create function eclesia.acessa_unidade(p_organizacao_id uuid, p_igreja_id uuid, p_unidade_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from eclesia.meus_vinculos() v
    where v.organizacao_id = p_organizacao_id
      and (
        v.papel = 'admin_organizacao'
        or exists (
          select 1 from public.acessos_usuario a
          where a.vinculo_id = v.vinculo_id
            and (a.unidade_id = p_unidade_id or a.igreja_id = p_igreja_id)
        )
      )
  );
$$;

create function eclesia.unidades_acessiveis()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from public.unidades u
  where eclesia.acessa_unidade(u.organizacao_id, u.igreja_id, u.id);
$$;

-- Igreja visível: acesso à igreja inteira ou a alguma unidade dela.
create function eclesia.acessa_igreja(p_organizacao_id uuid, p_igreja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from eclesia.meus_vinculos() v
    where v.organizacao_id = p_organizacao_id
      and (
        v.papel = 'admin_organizacao'
        or exists (
          select 1
          from public.acessos_usuario a
          left join public.unidades u on u.id = a.unidade_id
          where a.vinculo_id = v.vinculo_id
            and (a.igreja_id = p_igreja_id or u.igreja_id = p_igreja_id)
        )
      )
  );
$$;

-- Igrejas que o usuário logado administra (admin da organização ou
-- acesso de igreja inteira com papel admin_igreja).
create function eclesia.igrejas_administradas()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.id
  from public.igrejas i
  join eclesia.meus_vinculos() v on v.organizacao_id = i.organizacao_id
  where v.papel = 'admin_organizacao'
     or exists (
       select 1 from public.acessos_usuario a
       where a.vinculo_id = v.vinculo_id
         and a.igreja_id = i.id
         and coalesce(a.papel, v.papel) = 'admin_igreja'
     );
$$;

-- CNPJs ligados a unidades acessíveis (o admin da organização vê todos pela política).
create function eclesia.pessoas_juridicas_de_unidades_acessiveis()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.pessoa_juridica_id
  from public.unidades u
  where u.pessoa_juridica_id is not null
    and eclesia.acessa_unidade(u.organizacao_id, u.igreja_id, u.id);
$$;

-- Nível efetivo (0 a 3) do usuário logado em um módulo, numa unidade.
create function eclesia.nivel_permissao(p_unidade_id uuid, p_modulo text)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organizacao_id uuid;
  v_igreja_id uuid;
  v_vinculo_id uuid;
  v_papel text;
  v_base smallint;
  v_ajuste smallint;
begin
  select u.organizacao_id, u.igreja_id into v_organizacao_id, v_igreja_id
  from public.unidades u where u.id = p_unidade_id;
  if v_organizacao_id is null then return 0; end if;

  select v.vinculo_id, v.papel into v_vinculo_id, v_papel
  from eclesia.meus_vinculos() v where v.organizacao_id = v_organizacao_id;
  if v_vinculo_id is null then return 0; end if;
  if v_papel = 'admin_organizacao' then return 3; end if;

  select max(pp.nivel) into v_base
  from public.acessos_usuario a
  join public.papel_permissoes pp on pp.papel = coalesce(a.papel, v_papel) and pp.modulo = p_modulo
  where a.vinculo_id = v_vinculo_id
    and (a.unidade_id = p_unidade_id or a.igreja_id = v_igreja_id);

  -- Sem acesso à unidade, nenhum ajuste individual libera nada.
  if v_base is null then return 0; end if;

  -- Ajuste individual: o específico da unidade vence o geral.
  select pi.nivel into v_ajuste
  from public.permissoes_individuais pi
  where pi.vinculo_id = v_vinculo_id
    and pi.modulo = p_modulo
    and (pi.unidade_id = p_unidade_id or pi.unidade_id is null)
  order by pi.unidade_id nulls last
  limit 1;

  return coalesce(v_ajuste, v_base);
end;
$$;

-- Vínculos que o usuário logado pode ver: o próprio, todos da organização
-- (admin da organização) e os que têm acesso numa igreja que ele administra.
create function eclesia.vinculos_visiveis()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ou.id from public.organizacao_usuarios ou where ou.usuario_id = (select auth.uid())
  union
  select ou.id
  from public.organizacao_usuarios ou
  join eclesia.meus_vinculos() v on v.organizacao_id = ou.organizacao_id and v.papel = 'admin_organizacao'
  union
  select a.vinculo_id
  from public.acessos_usuario a
  left join public.unidades u on u.id = a.unidade_id
  where coalesce(a.igreja_id, u.igreja_id) in (select eclesia.igrejas_administradas());
$$;

create function eclesia.usuarios_visiveis()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ou.usuario_id from public.organizacao_usuarios ou
  where ou.id in (select eclesia.vinculos_visiveis());
$$;

-- Quem pode conceder/remover um acesso: admin da organização; ou admin da
-- igreja alvo, para papéis abaixo de admin_igreja (sem escalada de privilégio).
create function eclesia.pode_gerir_acesso(
  p_organizacao_id uuid,
  p_vinculo_id uuid,
  p_igreja_id uuid,
  p_unidade_id uuid,
  p_papel text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_igreja_alvo uuid;
  v_papel_alvo text;
  v_hierarquia int;
begin
  if eclesia.eh_admin_organizacao(p_organizacao_id) then return true; end if;

  v_igreja_alvo := p_igreja_id;
  if v_igreja_alvo is null then
    select u.igreja_id into v_igreja_alvo
    from public.unidades u where u.id = p_unidade_id and u.organizacao_id = p_organizacao_id;
  end if;
  if v_igreja_alvo is null or v_igreja_alvo not in (select eclesia.igrejas_administradas()) then
    return false;
  end if;

  select coalesce(p_papel, ou.papel) into v_papel_alvo
  from public.organizacao_usuarios ou
  where ou.id = p_vinculo_id and ou.organizacao_id = p_organizacao_id;
  if v_papel_alvo is null then return false; end if;

  select p.hierarquia into v_hierarquia from public.papeis p where p.codigo = v_papel_alvo;
  return v_hierarquia > (select p.hierarquia from public.papeis p where p.codigo = 'admin_igreja');
end;
$$;

revoke all on all functions in schema eclesia from public;
grant execute on function
  eclesia.eh_admin_plataforma(),
  eclesia.papel_na_organizacao(uuid),
  eclesia.eh_membro(uuid),
  eclesia.eh_admin_organizacao(uuid),
  eclesia.meus_vinculos(),
  eclesia.acessa_unidade(uuid, uuid, uuid),
  eclesia.unidades_acessiveis(),
  eclesia.acessa_igreja(uuid, uuid),
  eclesia.igrejas_administradas(),
  eclesia.pessoas_juridicas_de_unidades_acessiveis(),
  eclesia.nivel_permissao(uuid, text),
  eclesia.vinculos_visiveis(),
  eclesia.usuarios_visiveis(),
  eclesia.pode_gerir_acesso(uuid, uuid, uuid, uuid, text),
  eclesia.cnpj_valido(text)
to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.perfis enable row level security;
alter table public.administradores_plataforma enable row level security;
alter table public.organizacoes enable row level security;
alter table public.denominacoes enable row level security;
alter table public.pessoas_juridicas enable row level security;
alter table public.igrejas enable row level security;
alter table public.unidades enable row level security;
alter table public.modulos enable row level security;
alter table public.papeis enable row level security;
alter table public.papel_permissoes enable row level security;
alter table public.organizacao_usuarios enable row level security;
alter table public.acessos_usuario enable row level security;
alter table public.permissoes_individuais enable row level security;
alter table public.convites enable row level security;

-- Catálogos: leitura para usuários logados.
create policy "catalogo de modulos" on public.modulos for select to authenticated using (true);
create policy "catalogo de papeis" on public.papeis for select to authenticated using (true);
create policy "catalogo de permissoes" on public.papel_permissoes for select to authenticated using (true);

-- Perfis
create policy "perfis: ler o proprio e os de quem administro" on public.perfis
  for select to authenticated
  using (id = (select auth.uid()) or id in (select eclesia.usuarios_visiveis()));
create policy "perfis: editar o proprio" on public.perfis
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Administradores da plataforma: cada um enxerga só o próprio registro.
create policy "admin plataforma: ler o proprio" on public.administradores_plataforma
  for select to authenticated
  using (usuario_id = (select auth.uid()));

-- Organizações
create policy "organizacoes: membros e plataforma leem" on public.organizacoes
  for select to authenticated
  using (eclesia.eh_membro(id) or eclesia.eh_admin_plataforma());
create policy "organizacoes: admin da organizacao edita" on public.organizacoes
  for update to authenticated
  using (eclesia.eh_admin_organizacao(id))
  with check (eclesia.eh_admin_organizacao(id));

-- Denominações
create policy "denominacoes: membros leem" on public.denominacoes
  for select to authenticated
  using (eclesia.eh_membro(organizacao_id));
create policy "denominacoes: admin da organizacao cria" on public.denominacoes
  for insert to authenticated
  with check (eclesia.eh_admin_organizacao(organizacao_id));
create policy "denominacoes: admin da organizacao edita" on public.denominacoes
  for update to authenticated
  using (eclesia.eh_admin_organizacao(organizacao_id))
  with check (eclesia.eh_admin_organizacao(organizacao_id));

-- Pessoas jurídicas (CNPJs)
create policy "cnpjs: leitura conforme unidades" on public.pessoas_juridicas
  for select to authenticated
  using (
    eclesia.eh_admin_organizacao(organizacao_id)
    or id in (select eclesia.pessoas_juridicas_de_unidades_acessiveis())
  );
create policy "cnpjs: admin da organizacao cria" on public.pessoas_juridicas
  for insert to authenticated
  with check (eclesia.eh_admin_organizacao(organizacao_id));
create policy "cnpjs: admin da organizacao edita" on public.pessoas_juridicas
  for update to authenticated
  using (eclesia.eh_admin_organizacao(organizacao_id))
  with check (eclesia.eh_admin_organizacao(organizacao_id));

-- Igrejas
create policy "igrejas: leitura conforme acesso" on public.igrejas
  for select to authenticated
  using (eclesia.acessa_igreja(organizacao_id, id));
create policy "igrejas: admin da organizacao cria" on public.igrejas
  for insert to authenticated
  with check (eclesia.eh_admin_organizacao(organizacao_id));
create policy "igrejas: administradores editam" on public.igrejas
  for update to authenticated
  using (id in (select eclesia.igrejas_administradas()))
  with check (id in (select eclesia.igrejas_administradas()));

-- Unidades
create policy "unidades: leitura conforme acesso" on public.unidades
  for select to authenticated
  using (eclesia.acessa_unidade(organizacao_id, igreja_id, id));
create policy "unidades: administradores da igreja criam" on public.unidades
  for insert to authenticated
  with check (igreja_id in (select eclesia.igrejas_administradas()));
create policy "unidades: edicao com permissao organizacional" on public.unidades
  for update to authenticated
  using (eclesia.nivel_permissao(id, 'organizacional') >= 2)
  with check (eclesia.nivel_permissao(id, 'organizacional') >= 2);

-- Vínculos (alterações só pelas funções da API, migration 6)
create policy "vinculos: leitura" on public.organizacao_usuarios
  for select to authenticated
  using (id in (select eclesia.vinculos_visiveis()));

-- Acessos
create policy "acessos: leitura" on public.acessos_usuario
  for select to authenticated
  using (vinculo_id in (select eclesia.vinculos_visiveis()));
create policy "acessos: conceder" on public.acessos_usuario
  for insert to authenticated
  with check (eclesia.pode_gerir_acesso(organizacao_id, vinculo_id, igreja_id, unidade_id, papel));
create policy "acessos: remover" on public.acessos_usuario
  for delete to authenticated
  using (eclesia.pode_gerir_acesso(organizacao_id, vinculo_id, igreja_id, unidade_id, papel));

-- Permissões individuais
create policy "permissoes individuais: leitura" on public.permissoes_individuais
  for select to authenticated
  using (vinculo_id in (select eclesia.vinculos_visiveis()));
create policy "permissoes individuais: admin cria" on public.permissoes_individuais
  for insert to authenticated
  with check (eclesia.eh_admin_organizacao(organizacao_id));
create policy "permissoes individuais: admin edita" on public.permissoes_individuais
  for update to authenticated
  using (eclesia.eh_admin_organizacao(organizacao_id))
  with check (eclesia.eh_admin_organizacao(organizacao_id));
create policy "permissoes individuais: admin remove" on public.permissoes_individuais
  for delete to authenticated
  using (eclesia.eh_admin_organizacao(organizacao_id));

-- Convites (criação e cancelamento só pelas funções da API)
create policy "convites: leitura" on public.convites
  for select to authenticated
  using (eclesia.eh_admin_organizacao(organizacao_id) or criado_por = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos). Nada para "anon".
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.modulos, public.papeis, public.papel_permissoes to authenticated;

grant select on public.perfis to authenticated;
grant update (nome, telefone) on public.perfis to authenticated;

grant select on public.administradores_plataforma to authenticated;

grant select on public.organizacoes to authenticated;
grant update (nome) on public.organizacoes to authenticated;

grant select on public.denominacoes to authenticated;
grant insert (organizacao_id, nome, sigla, situacao) on public.denominacoes to authenticated;
grant update (nome, sigla, situacao) on public.denominacoes to authenticated;

grant select on public.pessoas_juridicas to authenticated;
grant insert (organizacao_id, cnpj, razao_social, nome_fantasia, cep, logradouro, numero, complemento, bairro, cidade, uf, situacao)
  on public.pessoas_juridicas to authenticated;
grant update (razao_social, nome_fantasia, cep, logradouro, numero, complemento, bairro, cidade, uf, situacao)
  on public.pessoas_juridicas to authenticated;

grant select on public.igrejas to authenticated;
grant insert (organizacao_id, denominacao_id, nome, situacao) on public.igrejas to authenticated;
grant update (denominacao_id, nome, situacao) on public.igrejas to authenticated;

grant select on public.unidades to authenticated;
grant insert (organizacao_id, igreja_id, tipo, unidade_superior_id, pessoa_juridica_id, nome, email, telefone,
              cep, logradouro, numero, complemento, bairro, cidade, uf, situacao)
  on public.unidades to authenticated;
grant update (tipo, unidade_superior_id, pessoa_juridica_id, nome, email, telefone,
              cep, logradouro, numero, complemento, bairro, cidade, uf, situacao)
  on public.unidades to authenticated;

grant select on public.organizacao_usuarios to authenticated;

grant select, delete on public.acessos_usuario to authenticated;
grant insert (organizacao_id, vinculo_id, igreja_id, unidade_id, papel) on public.acessos_usuario to authenticated;

grant select, delete on public.permissoes_individuais to authenticated;
grant insert (organizacao_id, vinculo_id, modulo, unidade_id, nivel) on public.permissoes_individuais to authenticated;
grant update (nivel) on public.permissoes_individuais to authenticated;

-- O hash do token nunca é lido pela API.
grant select (id, organizacao_id, email, papel, igrejas, unidades, expira_em, situacao,
              aceito_por, aceito_em, criado_em, criado_por, atualizado_em, atualizado_por)
  on public.convites to authenticated;
