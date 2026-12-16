-- =============================================================================
-- Eclésia Gestão — Fase 3 — Migration 8: membros
--
-- Cadastro de membros por unidade, com familiares, funções ministeriais e
-- histórico de situação (inativar exige motivo).
--
-- Privacidade (LGPD; filiação religiosa é dado sensível), decidido com o Carlos:
-- - Dados básicos (nome, unidade, situação, membro desde, funções) ficam em
--   "membros" e "membro_funcoes": quem tem CONSULTA (nível 1) no módulo vê.
-- - Dados pessoais (nascimento, CPF, contato, endereço, batismo, igreja anterior,
--   observações), familiares e histórico de situação ficam em tabelas separadas:
--   só quem tem EDIÇÃO (nível 2) ou mais na unidade do membro vê.
-- - CPF opcional, validado e único por organização. RG não é guardado.
-- - A auditoria dessas tabelas guarda só QUAIS campos mudaram, nunca os valores.
-- - O administrador da plataforma não tem acesso (como em todo o sistema).
-- - Nada é excluído: membro é inativado (com motivo), familiar é marcado como
--   removido e função é encerrada com data de fim.
-- - Mudar de igreja fica para o módulo de transferências; aqui só se muda de
--   unidade dentro da mesma igreja.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- CPF (11 dígitos, 2 verificadores). A mesma regra está em lib/cpf.ts.
-- -----------------------------------------------------------------------------
create function eclesia.cpf_valido(p_cpf text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := coalesce(p_cpf, '');
  soma int;
  dv1 int;
  dv2 int;
begin
  if v !~ '^[0-9]{11}$' or v ~ '^(.)\1{10}$' then return false; end if;
  soma := 0;
  for i in 1..9 loop
    soma := soma + (ascii(substr(v, i, 1)) - 48) * (11 - i);
  end loop;
  dv1 := (soma * 10) % 11;
  if dv1 = 10 then dv1 := 0; end if;
  soma := 0;
  for i in 1..10 loop
    soma := soma + (ascii(substr(v, i, 1)) - 48) * (12 - i);
  end loop;
  dv2 := (soma * 10) % 11;
  if dv2 = 10 then dv2 := 0; end if;
  return dv1 = ascii(substr(v, 10, 1)) - 48 and dv2 = ascii(substr(v, 11, 1)) - 48;
end;
$$;

-- -----------------------------------------------------------------------------
-- Auditoria mínima: registra quem, quando, qual registro e QUAIS campos mudaram,
-- sem copiar dados pessoais para a auditoria.
-- -----------------------------------------------------------------------------
create function eclesia.registrar_auditoria_minima()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_linha jsonb := coalesce(v_depois, v_antes);
  v_ignorar text[] := array['criado_em', 'criado_por', 'atualizado_em', 'atualizado_por'];
  v_campos text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into v_campos
    from jsonb_object_keys(v_depois) k
    where k <> all (v_ignorar) and (v_antes -> k) is distinct from (v_depois -> k);
    if cardinality(v_campos) = 0 then return null; end if;
  else
    select coalesce(array_agg(k order by k), '{}') into v_campos
    from jsonb_each(v_linha) e(k, valor)
    where k <> all (v_ignorar) and valor <> 'null'::jsonb;
  end if;

  insert into public.auditoria (organizacao_id, usuario_id, tabela, registro_id, operacao, dados_anteriores, dados_novos)
  values (
    (v_linha ->> 'organizacao_id')::uuid,
    (select auth.uid()),
    tg_table_name,
    coalesce(v_linha ->> 'id', v_linha ->> 'membro_id')::uuid,
    tg_op,
    null,
    jsonb_build_object('campos_alterados', to_jsonb(v_campos), 'membro_id', v_linha -> 'membro_id', 'valores_registrados', false)
  );
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Funções ministeriais (catálogo da organização)
-- -----------------------------------------------------------------------------
create table public.funcoes_ministeriais (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id)
);
create unique index funcoes_ministeriais_nome_unico on public.funcoes_ministeriais (organizacao_id, lower(trim(nome)));

-- -----------------------------------------------------------------------------
-- Membros (dados básicos)
-- -----------------------------------------------------------------------------
create table public.membros (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  unidade_id uuid not null,
  nome text not null check (char_length(trim(nome)) between 3 and 160),
  membro_desde date check (membro_desde is null or membro_desde >= date '1900-01-01'),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'inativo')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create index membros_organizacao_nome_idx on public.membros (organizacao_id, lower(nome));
create index membros_unidade_idx on public.membros (unidade_id);

-- Nível do usuário logado no módulo de membros, na unidade do membro.
create function eclesia.nivel_no_membro(p_membro_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select eclesia.nivel_permissao(m.unidade_id, 'membros') from public.membros m where m.id = p_membro_id
  ), 0)::smallint;
$$;

create function eclesia.validar_membro()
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
      if v_nova.igreja_id is distinct from v_igreja_antiga then
        raise exception 'Para levar o membro a outra igreja, use a transferência de membros.' using errcode = '22023';
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger membros_validacao before insert or update on public.membros
  for each row execute function eclesia.validar_membro();

-- -----------------------------------------------------------------------------
-- Dados pessoais (1 para 1 com o membro; só edição em diante)
-- -----------------------------------------------------------------------------
create table public.membros_dados_pessoais (
  membro_id uuid primary key,
  organizacao_id uuid not null references public.organizacoes (id),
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
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (data_batismo is null or data_nascimento is null or data_batismo >= data_nascimento),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id)
);
create unique index membros_cpf_unico on public.membros_dados_pessoais (organizacao_id, cpf) where cpf is not null;

create function eclesia.validar_dados_pessoais()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.membro_id is distinct from old.membro_id then
    raise exception 'Os dados pessoais não mudam de membro.' using errcode = '42501';
  end if;
  if new.data_nascimento > current_date or new.data_batismo > current_date then
    raise exception 'Datas de nascimento e de batismo não podem ser no futuro.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger membros_dados_pessoais_validacao before insert or update on public.membros_dados_pessoais
  for each row execute function eclesia.validar_dados_pessoais();

-- -----------------------------------------------------------------------------
-- Familiares
-- -----------------------------------------------------------------------------
create table public.membros_familiares (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  membro_id uuid not null,
  parentesco text not null check (parentesco in ('conjuge', 'filho', 'pai', 'mae', 'irmao', 'outro')),
  nome text not null check (char_length(trim(nome)) between 2 and 160),
  data_nascimento date check (data_nascimento is null or data_nascimento >= date '1900-01-01'),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'removido')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id)
);
create index membros_familiares_membro_idx on public.membros_familiares (membro_id);

create function eclesia.validar_familiar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'ativo';
  elsif old.situacao = 'removido' then
    raise exception 'Familiar removido não pode ser alterado.' using errcode = '42501';
  end if;
  if new.data_nascimento > current_date then
    raise exception 'A data de nascimento não pode ser no futuro.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger membros_familiares_validacao before insert or update on public.membros_familiares
  for each row execute function eclesia.validar_familiar();

-- -----------------------------------------------------------------------------
-- Funções exercidas pelo membro
-- -----------------------------------------------------------------------------
create table public.membro_funcoes (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  membro_id uuid not null,
  funcao_id uuid not null,
  data_inicio date check (data_inicio is null or data_inicio >= date '1900-01-01'),
  data_fim date,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (data_fim is null or data_inicio is null or data_fim >= data_inicio),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id),
  foreign key (funcao_id, organizacao_id) references public.funcoes_ministeriais (id, organizacao_id)
);
create unique index membro_funcoes_uma_em_exercicio on public.membro_funcoes (membro_id, funcao_id) where data_fim is null;
create index membro_funcoes_funcao_idx on public.membro_funcoes (funcao_id);

create function eclesia.validar_membro_funcao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.funcoes_ministeriais f where f.id = new.funcao_id and f.situacao = 'ativa') then
      raise exception 'A função ministerial está inativa.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.membros m where m.id = new.membro_id and m.situacao = 'ativo') then
      raise exception 'Só membros ativos recebem novas funções.' using errcode = '22023';
    end if;
  end if;
  if new.data_inicio > current_date or new.data_fim > current_date then
    raise exception 'As datas da função não podem ser no futuro.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger membro_funcoes_validacao before insert or update on public.membro_funcoes
  for each row execute function eclesia.validar_membro_funcao();

-- -----------------------------------------------------------------------------
-- Histórico de situação (só pela função alterar_situacao_membro)
-- -----------------------------------------------------------------------------
create table public.membros_situacoes (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  membro_id uuid not null,
  situacao_anterior text not null check (situacao_anterior in ('ativo', 'inativo')),
  situacao_nova text not null check (situacao_nova in ('ativo', 'inativo')),
  motivo text check (motivo is null or char_length(trim(motivo)) between 5 and 500),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (situacao_nova <> 'inativo' or motivo is not null),
  foreign key (membro_id, organizacao_id) references public.membros (id, organizacao_id)
);
create index membros_situacoes_membro_idx on public.membros_situacoes (membro_id, criado_em desc);

-- -----------------------------------------------------------------------------
-- Carimbos, trava de organização, sem exclusão e auditoria
-- -----------------------------------------------------------------------------
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'funcoes_ministeriais', 'membros', 'membros_dados_pessoais', 'membros_familiares', 'membro_funcoes', 'membros_situacoes'
  ] loop
    execute format('create trigger %I before insert or update on public.%I
                      for each row execute function eclesia.carimbar_registro()', v_tabela || '_carimbo', v_tabela);
    execute format('create trigger %I before update on public.%I
                      for each row execute function eclesia.impedir_troca_de_organizacao()', v_tabela || '_trava_organizacao', v_tabela);
    execute format('create trigger %I before delete on public.%I
                      for each row execute function eclesia.impedir_exclusao()', v_tabela || '_sem_exclusao', v_tabela);
  end loop;
end;
$$;

-- O catálogo de funções não tem dado pessoal: auditoria completa.
create trigger funcoes_ministeriais_auditoria after insert or update or delete on public.funcoes_ministeriais
  for each row execute function eclesia.registrar_auditoria();

-- Tabelas com dados de pessoas: auditoria mínima (só os nomes dos campos).
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['membros', 'membros_dados_pessoais', 'membros_familiares', 'membro_funcoes', 'membros_situacoes'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
                      for each row execute function eclesia.registrar_auditoria_minima()', v_tabela || '_auditoria', v_tabela);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.funcoes_ministeriais enable row level security;
alter table public.membros enable row level security;
alter table public.membros_dados_pessoais enable row level security;
alter table public.membros_familiares enable row level security;
alter table public.membro_funcoes enable row level security;
alter table public.membros_situacoes enable row level security;

create policy "funcoes: quem usa membros le" on public.funcoes_ministeriais
  for select to authenticated using (eclesia.nivel_maximo(organizacao_id, 'membros') >= 1);
create policy "funcoes: administracao de membros cria" on public.funcoes_ministeriais
  for insert to authenticated with check (eclesia.nivel_maximo(organizacao_id, 'membros') >= 3);
create policy "funcoes: administracao de membros edita" on public.funcoes_ministeriais
  for update to authenticated
  using (eclesia.nivel_maximo(organizacao_id, 'membros') >= 3)
  with check (eclesia.nivel_maximo(organizacao_id, 'membros') >= 3);

create policy "membros: consulta na unidade le os dados basicos" on public.membros
  for select to authenticated using (eclesia.nivel_permissao(unidade_id, 'membros') >= 1);
create policy "membros: edicao na unidade cadastra" on public.membros
  for insert to authenticated with check (eclesia.nivel_permissao(unidade_id, 'membros') >= 2);
create policy "membros: edicao na unidade altera" on public.membros
  for update to authenticated
  using (eclesia.nivel_permissao(unidade_id, 'membros') >= 2)
  with check (eclesia.nivel_permissao(unidade_id, 'membros') >= 2);

create policy "dados pessoais: so edicao em diante le" on public.membros_dados_pessoais
  for select to authenticated using (eclesia.nivel_no_membro(membro_id) >= 2);
create policy "dados pessoais: edicao cadastra" on public.membros_dados_pessoais
  for insert to authenticated with check (eclesia.nivel_no_membro(membro_id) >= 2);
create policy "dados pessoais: edicao altera" on public.membros_dados_pessoais
  for update to authenticated
  using (eclesia.nivel_no_membro(membro_id) >= 2)
  with check (eclesia.nivel_no_membro(membro_id) >= 2);

create policy "familiares: so edicao em diante le" on public.membros_familiares
  for select to authenticated using (eclesia.nivel_no_membro(membro_id) >= 2);
create policy "familiares: edicao cadastra" on public.membros_familiares
  for insert to authenticated with check (eclesia.nivel_no_membro(membro_id) >= 2);
create policy "familiares: edicao altera" on public.membros_familiares
  for update to authenticated
  using (eclesia.nivel_no_membro(membro_id) >= 2)
  with check (eclesia.nivel_no_membro(membro_id) >= 2);

create policy "funcoes do membro: consulta le" on public.membro_funcoes
  for select to authenticated using (eclesia.nivel_no_membro(membro_id) >= 1);
create policy "funcoes do membro: edicao atribui" on public.membro_funcoes
  for insert to authenticated with check (eclesia.nivel_no_membro(membro_id) >= 2);
create policy "funcoes do membro: edicao altera" on public.membro_funcoes
  for update to authenticated
  using (eclesia.nivel_no_membro(membro_id) >= 2)
  with check (eclesia.nivel_no_membro(membro_id) >= 2);

create policy "historico de situacao: so edicao em diante le" on public.membros_situacoes
  for select to authenticated using (eclesia.nivel_no_membro(membro_id) >= 2);

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos, por coluna)
-- -----------------------------------------------------------------------------
grant select on public.funcoes_ministeriais to authenticated;
grant insert (organizacao_id, nome, situacao) on public.funcoes_ministeriais to authenticated;
grant update (nome, situacao) on public.funcoes_ministeriais to authenticated;

grant select on public.membros to authenticated;
grant insert (organizacao_id, unidade_id, nome, membro_desde) on public.membros to authenticated;
grant update (unidade_id, nome, membro_desde) on public.membros to authenticated;

grant select on public.membros_dados_pessoais to authenticated;
grant insert (membro_id, organizacao_id, data_nascimento, sexo, estado_civil, cpf, email, telefone, cep, logradouro, numero,
              complemento, bairro, cidade, uf, data_batismo, igreja_anterior, observacoes)
  on public.membros_dados_pessoais to authenticated;
grant update (data_nascimento, sexo, estado_civil, cpf, email, telefone, cep, logradouro, numero, complemento, bairro, cidade,
              uf, data_batismo, igreja_anterior, observacoes)
  on public.membros_dados_pessoais to authenticated;

grant select on public.membros_familiares to authenticated;
grant insert (organizacao_id, membro_id, parentesco, nome, data_nascimento) on public.membros_familiares to authenticated;
grant update (parentesco, nome, data_nascimento, situacao) on public.membros_familiares to authenticated;

grant select on public.membro_funcoes to authenticated;
grant insert (organizacao_id, membro_id, funcao_id, data_inicio, data_fim) on public.membro_funcoes to authenticated;
grant update (data_inicio, data_fim) on public.membro_funcoes to authenticated;

grant select on public.membros_situacoes to authenticated;

-- -----------------------------------------------------------------------------
-- Funções da API
-- -----------------------------------------------------------------------------

-- Cadastra ou altera o membro e os dados pessoais numa só transação. Roda com a
-- permissão de quem chama (RLS). Campos vazios chegam como null.
create function public.salvar_membro(p_organizacao_id uuid, p_membro_id uuid, p_basico jsonb, p_pessoal jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_membro_id;
begin
  if v_id is null then
    insert into public.membros (organizacao_id, unidade_id, nome, membro_desde)
    values (p_organizacao_id, (p_basico ->> 'unidade_id')::uuid, p_basico ->> 'nome', (p_basico ->> 'membro_desde')::date)
    returning id into v_id;
  else
    update public.membros
    set unidade_id = (p_basico ->> 'unidade_id')::uuid, nome = p_basico ->> 'nome', membro_desde = (p_basico ->> 'membro_desde')::date
    where id = v_id and organizacao_id = p_organizacao_id;
    if not found then
      raise exception 'Membro não encontrado ou sem permissão para alterá-lo.' using errcode = '42501';
    end if;
  end if;

  insert into public.membros_dados_pessoais (
    membro_id, organizacao_id, data_nascimento, sexo, estado_civil, cpf, email, telefone, cep, logradouro, numero,
    complemento, bairro, cidade, uf, data_batismo, igreja_anterior, observacoes
  ) values (
    v_id, p_organizacao_id, (p_pessoal ->> 'data_nascimento')::date, p_pessoal ->> 'sexo', p_pessoal ->> 'estado_civil',
    p_pessoal ->> 'cpf', p_pessoal ->> 'email', p_pessoal ->> 'telefone', p_pessoal ->> 'cep', p_pessoal ->> 'logradouro',
    p_pessoal ->> 'numero', p_pessoal ->> 'complemento', p_pessoal ->> 'bairro', p_pessoal ->> 'cidade', p_pessoal ->> 'uf',
    (p_pessoal ->> 'data_batismo')::date, p_pessoal ->> 'igreja_anterior', p_pessoal ->> 'observacoes'
  )
  on conflict (membro_id) do update set
    data_nascimento = excluded.data_nascimento, sexo = excluded.sexo, estado_civil = excluded.estado_civil,
    cpf = excluded.cpf, email = excluded.email, telefone = excluded.telefone, cep = excluded.cep,
    logradouro = excluded.logradouro, numero = excluded.numero, complemento = excluded.complemento,
    bairro = excluded.bairro, cidade = excluded.cidade, uf = excluded.uf, data_batismo = excluded.data_batismo,
    igreja_anterior = excluded.igreja_anterior, observacoes = excluded.observacoes;
  return v_id;
end;
$$;

-- Ativa ou inativa o membro, registrando o histórico. Inativar exige motivo.
create function public.alterar_situacao_membro(p_membro_id uuid, p_situacao text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membro record;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select m.id, m.organizacao_id, m.situacao into v_membro from public.membros m where m.id = p_membro_id;
  if v_membro.id is null or eclesia.nivel_no_membro(p_membro_id) < 2 then
    raise exception 'Membro não encontrado ou sem permissão para alterá-lo.' using errcode = '42501';
  end if;
  if p_situacao not in ('ativo', 'inativo') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_situacao = v_membro.situacao then
    raise exception 'O membro já está nessa situação.' using errcode = '22023';
  end if;
  if p_situacao = 'inativo' and (v_motivo is null or char_length(v_motivo) < 5) then
    raise exception 'Informe o motivo da inativação (mínimo de 5 caracteres).' using errcode = '22023';
  end if;
  if v_motivo is not null and char_length(v_motivo) not between 5 and 500 then
    raise exception 'O motivo deve ter entre 5 e 500 caracteres.' using errcode = '22023';
  end if;

  update public.membros set situacao = p_situacao where id = p_membro_id;
  insert into public.membros_situacoes (organizacao_id, membro_id, situacao_anterior, situacao_nova, motivo)
  values (v_membro.organizacao_id, p_membro_id, v_membro.situacao, p_situacao, v_motivo);
end;
$$;

revoke all on function public.salvar_membro(uuid, uuid, jsonb, jsonb) from public, anon;
revoke all on function public.alterar_situacao_membro(uuid, text, text) from public, anon;
grant execute on function public.salvar_membro(uuid, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.alterar_situacao_membro(uuid, text, text) to authenticated;

revoke all on function
  eclesia.cpf_valido(text),
  eclesia.registrar_auditoria_minima(),
  eclesia.nivel_no_membro(uuid),
  eclesia.validar_membro(),
  eclesia.validar_dados_pessoais(),
  eclesia.validar_familiar(),
  eclesia.validar_membro_funcao()
from public;
grant execute on function eclesia.cpf_valido(text), eclesia.nivel_no_membro(uuid) to authenticated;

-- Ajuste da Fase 1: as funções de gatilho da auditoria não precisam ser
-- executáveis por ninguém (gatilhos rodam sem esse privilégio).
revoke all on function eclesia.registrar_auditoria(), eclesia.impedir_alteracao_da_auditoria() from public;
