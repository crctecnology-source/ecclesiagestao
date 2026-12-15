-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 2/6: estrutura organizacional
--
-- Entidades independentes (não confundir):
--   organizacoes        → o cliente da plataforma (tenant). Isolamento total.
--   denominacoes        → denominação religiosa cadastrada pela organização.
--   pessoas_juridicas   → CNPJs da organização (matriz/filial pela raiz do CNPJ).
--   igrejas             → igreja (instituição), opcionalmente ligada a uma denominação.
--   unidades            → locais de funcionamento: sede, filial, congregação,
--                         ponto de pregação. O acesso dos usuários é por unidade.
--
-- Chaves estrangeiras compostas (id, organizacao_id) garantem que nenhum
-- relacionamento atravesse organizações, mesmo que o código da aplicação erre.
-- =============================================================================

create table public.organizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(trim(nome)) between 2 and 160),
  tipo text not null check (tipo in ('denominacao', 'igreja_independente', 'grupo_multi_cnpj')),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'suspensa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
create unique index organizacoes_nome_unico on public.organizacoes (lower(trim(nome)));

create table public.denominacoes (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  nome text not null check (char_length(trim(nome)) between 2 and 160),
  sigla text check (sigla is null or char_length(trim(sigla)) between 1 and 20),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id)
);
create unique index denominacoes_nome_unico on public.denominacoes (organizacao_id, lower(trim(nome)));

create table public.pessoas_juridicas (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  cnpj text not null check (eclesia.cnpj_valido(cnpj)),
  razao_social text not null check (char_length(trim(razao_social)) between 2 and 200),
  nome_fantasia text check (nome_fantasia is null or char_length(trim(nome_fantasia)) between 1 and 200),
  -- Raiz (8 primeiros caracteres) identifica a mesma entidade; ordem 0001 = matriz.
  raiz text generated always as (left(cnpj, 8)) stored,
  matriz boolean generated always as (substr(cnpj, 9, 4) = '0001') stored,
  cep text check (cep is null or cep ~ '^[0-9]{8}$'),
  logradouro text check (logradouro is null or char_length(logradouro) <= 200),
  numero text check (numero is null or char_length(numero) <= 20),
  complemento text check (complemento is null or char_length(complemento) <= 100),
  bairro text check (bairro is null or char_length(bairro) <= 100),
  cidade text check (cidade is null or char_length(cidade) <= 100),
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (organizacao_id, cnpj),
  unique (id, organizacao_id)
);
create index pessoas_juridicas_raiz_idx on public.pessoas_juridicas (organizacao_id, raiz);
create index pessoas_juridicas_razao_idx on public.pessoas_juridicas (organizacao_id, lower(razao_social));

create table public.igrejas (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  denominacao_id uuid,
  nome text not null check (char_length(trim(nome)) between 2 and 160),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  foreign key (denominacao_id, organizacao_id) references public.denominacoes (id, organizacao_id)
);
create unique index igrejas_nome_unico on public.igrejas (organizacao_id, lower(trim(nome)));
create index igrejas_denominacao_idx on public.igrejas (denominacao_id);

create table public.unidades (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  igreja_id uuid not null,
  tipo text not null check (tipo in ('sede', 'filial', 'congregacao', 'ponto_de_pregacao')),
  unidade_superior_id uuid,
  pessoa_juridica_id uuid,
  nome text not null check (char_length(trim(nome)) between 2 and 160),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$'),
  cep text check (cep is null or cep ~ '^[0-9]{8}$'),
  logradouro text check (logradouro is null or char_length(logradouro) <= 200),
  numero text check (numero is null or char_length(numero) <= 20),
  complemento text check (complemento is null or char_length(complemento) <= 100),
  bairro text check (bairro is null or char_length(bairro) <= 100),
  cidade text check (cidade is null or char_length(cidade) <= 100),
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  unique (id, igreja_id),
  check (unidade_superior_id is null or unidade_superior_id <> id),
  check (tipo <> 'sede' or unidade_superior_id is null),
  foreign key (igreja_id, organizacao_id) references public.igrejas (id, organizacao_id),
  -- A unidade superior é sempre da mesma igreja.
  foreign key (unidade_superior_id, igreja_id) references public.unidades (id, igreja_id),
  -- O CNPJ é sempre da mesma organização.
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id)
);
create unique index unidades_nome_unico on public.unidades (igreja_id, lower(trim(nome)));
create unique index unidades_uma_sede_ativa on public.unidades (igreja_id) where tipo = 'sede' and situacao = 'ativa';
create index unidades_organizacao_idx on public.unidades (organizacao_id);
create index unidades_superior_idx on public.unidades (unidade_superior_id);
create index unidades_pessoa_juridica_idx on public.unidades (pessoa_juridica_id);

-- Hierarquia sem ciclos (A acima de B acima de A).
create function eclesia.impedir_ciclo_de_unidades()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_atual uuid := new.unidade_superior_id;
  v_passos int := 0;
begin
  while v_atual is not null loop
    if v_atual = new.id then
      raise exception 'A unidade superior escolhida criaria um ciclo na hierarquia.' using errcode = '23514';
    end if;
    v_passos := v_passos + 1;
    if v_passos > 50 then
      raise exception 'Hierarquia de unidades muito profunda.' using errcode = '23514';
    end if;
    select u.unidade_superior_id into v_atual from public.unidades u where u.id = v_atual;
  end loop;
  return new;
end;
$$;

create trigger unidades_sem_ciclo
  before insert or update of unidade_superior_id on public.unidades
  for each row execute function eclesia.impedir_ciclo_de_unidades();

-- Carimbos, trava de organização e bloqueio de exclusão.
create trigger organizacoes_carimbo before insert or update on public.organizacoes
  for each row execute function eclesia.carimbar_registro();
create trigger organizacoes_sem_exclusao before delete on public.organizacoes
  for each row execute function eclesia.impedir_exclusao();

create trigger denominacoes_carimbo before insert or update on public.denominacoes
  for each row execute function eclesia.carimbar_registro();
create trigger denominacoes_trava_organizacao before update on public.denominacoes
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger denominacoes_sem_exclusao before delete on public.denominacoes
  for each row execute function eclesia.impedir_exclusao();

create trigger pessoas_juridicas_carimbo before insert or update on public.pessoas_juridicas
  for each row execute function eclesia.carimbar_registro();
create trigger pessoas_juridicas_trava_organizacao before update on public.pessoas_juridicas
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger pessoas_juridicas_sem_exclusao before delete on public.pessoas_juridicas
  for each row execute function eclesia.impedir_exclusao();

create trigger igrejas_carimbo before insert or update on public.igrejas
  for each row execute function eclesia.carimbar_registro();
create trigger igrejas_trava_organizacao before update on public.igrejas
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger igrejas_sem_exclusao before delete on public.igrejas
  for each row execute function eclesia.impedir_exclusao();

create trigger unidades_carimbo before insert or update on public.unidades
  for each row execute function eclesia.carimbar_registro();
create trigger unidades_trava_organizacao before update on public.unidades
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger unidades_sem_exclusao before delete on public.unidades
  for each row execute function eclesia.impedir_exclusao();
