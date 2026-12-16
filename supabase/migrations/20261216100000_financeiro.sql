-- =============================================================================
-- Eclésia Gestão — Fase 2 — Migration 7: módulo financeiro
--
-- Livro caixa por CNPJ: cada lançamento acontece numa unidade e vai para o livro
-- do CNPJ responsável por ela, numa conta (caixa ou banco) desse mesmo CNPJ.
--
-- Permissões (módulo "financeiro", matriz da migration 3, por unidade):
--   1 Consulta      vê lançamentos das unidades a que tem acesso
--   2 Edição        lança, corrige, cancela e anexa comprovantes
--   3 Administração cadastra contas e categorias e fecha meses
--   Reabrir um mês fechado: só o administrador da organização, com motivo.
--
-- Regras:
-- - Valores em numeric(14,2), sempre positivos; o tipo diz se entra ou sai.
-- - Nada é excluído: lançamento errado é cancelado (com motivo), comprovante
--   é marcado como removido. Tudo passa pela auditoria imutável.
-- - Mês fechado não aceita inclusão, alteração nem cancelamento.
-- - Comprovantes ficam no Storage (bucket privado "comprovantes"), no caminho
--   {organizacao}/{lancamento}/{arquivo}, protegidos pela mesma regra.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

-- Maior nível do usuário logado num módulo, em qualquer unidade da organização.
create function eclesia.nivel_maximo(p_organizacao_id uuid, p_modulo text)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if eclesia.eh_admin_organizacao(p_organizacao_id) then return 3; end if;
  if not eclesia.eh_membro(p_organizacao_id) then return 0; end if;
  return coalesce((
    select max(eclesia.nivel_permissao(u.id, p_modulo))
    from public.unidades u
    where u.organizacao_id = p_organizacao_id
  ), 0);
end;
$$;

-- Nível do usuário logado num módulo, no CNPJ (maior nível entre as unidades
-- ligadas a ele; o administrador da organização tem administração em todos).
create function eclesia.nivel_no_cnpj(p_pessoa_juridica_id uuid, p_modulo text)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organizacao_id uuid;
begin
  select pj.organizacao_id into v_organizacao_id
  from public.pessoas_juridicas pj where pj.id = p_pessoa_juridica_id;
  if v_organizacao_id is null then return 0; end if;
  if eclesia.eh_admin_organizacao(v_organizacao_id) then return 3; end if;
  return coalesce((
    select max(eclesia.nivel_permissao(u.id, p_modulo))
    from public.unidades u
    where u.pessoa_juridica_id = p_pessoa_juridica_id
  ), 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- Categorias (plano de contas simples, por organização)
-- -----------------------------------------------------------------------------
create table public.categorias_financeiras (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  tipo text not null check (tipo in ('receita', 'despesa')),
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id)
);
create unique index categorias_financeiras_nome_unico
  on public.categorias_financeiras (organizacao_id, tipo, lower(trim(nome)));

-- -----------------------------------------------------------------------------
-- Contas (caixa e contas bancárias), sempre de um CNPJ
-- -----------------------------------------------------------------------------
create table public.contas_financeiras (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  pessoa_juridica_id uuid not null,
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  tipo text not null check (tipo in ('caixa', 'conta_corrente', 'poupanca', 'aplicacao', 'outra')),
  banco text check (banco is null or char_length(banco) <= 80),
  agencia text check (agencia is null or char_length(agencia) <= 20),
  numero_conta text check (numero_conta is null or char_length(numero_conta) <= 30),
  saldo_inicial numeric(14, 2) not null default 0,
  data_saldo_inicial date not null,
  situacao text not null default 'ativa' check (situacao in ('ativa', 'inativa')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  unique (id, pessoa_juridica_id),
  check (data_saldo_inicial >= date '2000-01-01'),
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id)
);
create unique index contas_financeiras_nome_unico
  on public.contas_financeiras (pessoa_juridica_id, lower(trim(nome)));
create index contas_financeiras_organizacao_idx on public.contas_financeiras (organizacao_id);

-- -----------------------------------------------------------------------------
-- Fechamentos mensais (por CNPJ)
-- -----------------------------------------------------------------------------
create table public.fechamentos_mensais (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  pessoa_juridica_id uuid not null,
  competencia date not null check (extract(day from competencia) = 1),
  situacao text not null default 'fechado' check (situacao in ('fechado', 'reaberto')),
  motivo_reabertura text check (motivo_reabertura is null or char_length(trim(motivo_reabertura)) between 5 and 500),
  reaberto_em timestamptz,
  reaberto_por uuid,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check ((situacao = 'reaberto') = (motivo_reabertura is not null)),
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id)
);
create unique index fechamentos_um_ativo_por_mes
  on public.fechamentos_mensais (pessoa_juridica_id, competencia) where situacao = 'fechado';
create index fechamentos_organizacao_idx on public.fechamentos_mensais (organizacao_id, competencia desc);

create function eclesia.mes_fechado(p_pessoa_juridica_id uuid, p_data date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.fechamentos_mensais f
    where f.pessoa_juridica_id = p_pessoa_juridica_id
      and f.competencia = date_trunc('month', p_data)::date
      and f.situacao = 'fechado'
  );
$$;

create function eclesia.validar_fechamento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'fechado';
    new.motivo_reabertura := null;
    new.reaberto_em := null;
    new.reaberto_por := null;
    if new.competencia > date_trunc('month', current_date)::date then
      raise exception 'Não é possível fechar um mês que ainda não começou.' using errcode = '22023';
    end if;
  elsif new.pessoa_juridica_id is distinct from old.pessoa_juridica_id
        or new.competencia is distinct from old.competencia then
    raise exception 'O CNPJ e o mês de um fechamento não mudam.' using errcode = '42501';
  elsif old.situacao = 'reaberto' then
    raise exception 'Fechamento reaberto não volta a fechar; registre um novo fechamento.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger fechamentos_validacao before insert or update on public.fechamentos_mensais
  for each row execute function eclesia.validar_fechamento();

-- Conta: o saldo inicial não muda se já houver mês fechado a partir dele.
create function eclesia.validar_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.pessoa_juridica_id is distinct from old.pessoa_juridica_id then
      raise exception 'A conta não pode mudar de CNPJ.' using errcode = '42501';
    end if;
    if (new.saldo_inicial, new.data_saldo_inicial) is distinct from (old.saldo_inicial, old.data_saldo_inicial)
       and exists (
         select 1 from public.fechamentos_mensais f
         where f.pessoa_juridica_id = old.pessoa_juridica_id
           and f.situacao = 'fechado'
           and f.competencia >= date_trunc('month', least(old.data_saldo_inicial, new.data_saldo_inicial))::date
       ) then
      raise exception 'Há mês fechado a partir da data do saldo inicial; reabra o mês para alterar o saldo inicial.'
        using errcode = '42501';
    end if;
    if new.data_saldo_inicial > old.data_saldo_inicial and exists (
      select 1 from public.lancamentos l
      where l.conta_id = old.id and l.situacao = 'ativo' and l.data < new.data_saldo_inicial
    ) then
      raise exception 'Há lançamentos anteriores à nova data do saldo inicial.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Lançamentos (receitas e despesas)
-- -----------------------------------------------------------------------------
create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  unidade_id uuid not null,
  pessoa_juridica_id uuid not null,
  conta_id uuid not null,
  categoria_id uuid not null,
  tipo text not null check (tipo in ('receita', 'despesa')),
  data date not null check (data >= date '2000-01-01'),
  descricao text not null check (char_length(trim(descricao)) between 3 and 200),
  valor numeric(14, 2) not null check (valor > 0),
  forma_pagamento text check (forma_pagamento is null or forma_pagamento in
    ('dinheiro', 'pix', 'transferencia', 'cartao_debito', 'cartao_credito', 'boleto', 'cheque', 'outra')),
  documento text check (documento is null or char_length(documento) <= 60),
  observacao text check (observacao is null or char_length(observacao) <= 500),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'cancelado')),
  motivo_cancelamento text check (motivo_cancelamento is null or char_length(trim(motivo_cancelamento)) between 5 and 500),
  cancelado_em timestamptz,
  cancelado_por uuid,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  check ((situacao = 'cancelado') = (motivo_cancelamento is not null)),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id),
  -- A conta é sempre do mesmo CNPJ do lançamento.
  foreign key (conta_id, pessoa_juridica_id) references public.contas_financeiras (id, pessoa_juridica_id),
  foreign key (categoria_id, organizacao_id) references public.categorias_financeiras (id, organizacao_id)
);
create index lancamentos_organizacao_data_idx on public.lancamentos (organizacao_id, data desc);
create index lancamentos_unidade_data_idx on public.lancamentos (unidade_id, data desc);
create index lancamentos_cnpj_data_idx on public.lancamentos (pessoa_juridica_id, data);
create index lancamentos_conta_idx on public.lancamentos (conta_id);
create index lancamentos_categoria_idx on public.lancamentos (categoria_id);

create function eclesia.validar_lancamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unidade record;
  v_categoria record;
  v_conta record;
begin
  if tg_op = 'UPDATE' then
    if old.situacao = 'cancelado' then
      raise exception 'Lançamento cancelado não pode ser alterado.' using errcode = '42501';
    end if;
    if eclesia.mes_fechado(old.pessoa_juridica_id, old.data) then
      raise exception 'O mês deste lançamento está fechado.' using errcode = '42501';
    end if;
    if new.situacao = 'cancelado' then
      -- Cancelar não muda mais nada no lançamento.
      if (new.unidade_id, new.conta_id, new.categoria_id, new.tipo, new.data, new.descricao, new.valor,
          new.forma_pagamento, new.documento, new.observacao)
         is distinct from
         (old.unidade_id, old.conta_id, old.categoria_id, old.tipo, old.data, old.descricao, old.valor,
          old.forma_pagamento, old.documento, old.observacao) then
        raise exception 'Ao cancelar, os demais dados do lançamento não mudam.' using errcode = '22023';
      end if;
      new.cancelado_em := now();
      new.cancelado_por := (select auth.uid());
      return new;
    end if;
  else
    new.situacao := 'ativo';
    new.motivo_cancelamento := null;
  end if;
  new.cancelado_em := null;
  new.cancelado_por := null;

  select u.pessoa_juridica_id, u.situacao into v_unidade
  from public.unidades u where u.id = new.unidade_id;
  if v_unidade.pessoa_juridica_id is null then
    raise exception 'A unidade não tem CNPJ responsável. Defina o CNPJ da unidade antes de lançar.'
      using errcode = '22023';
  end if;
  if v_unidade.situacao <> 'ativa' and (tg_op = 'INSERT' or new.unidade_id is distinct from old.unidade_id) then
    raise exception 'A unidade está inativa.' using errcode = '22023';
  end if;
  new.pessoa_juridica_id := v_unidade.pessoa_juridica_id;

  select c.tipo, c.situacao into v_categoria
  from public.categorias_financeiras c where c.id = new.categoria_id;
  if v_categoria.tipo is distinct from new.tipo then
    raise exception 'A categoria não é do tipo do lançamento (receita ou despesa).' using errcode = '22023';
  end if;
  if v_categoria.situacao <> 'ativa' and (tg_op = 'INSERT' or new.categoria_id is distinct from old.categoria_id) then
    raise exception 'A categoria está inativa.' using errcode = '22023';
  end if;

  select c.pessoa_juridica_id, c.situacao, c.data_saldo_inicial into v_conta
  from public.contas_financeiras c where c.id = new.conta_id;
  if v_conta.pessoa_juridica_id is distinct from new.pessoa_juridica_id then
    raise exception 'A conta não é do CNPJ responsável pela unidade.' using errcode = '22023';
  end if;
  if v_conta.situacao <> 'ativa' and (tg_op = 'INSERT' or new.conta_id is distinct from old.conta_id) then
    raise exception 'A conta está inativa.' using errcode = '22023';
  end if;
  if new.data < v_conta.data_saldo_inicial then
    raise exception 'A data é anterior ao saldo inicial da conta.' using errcode = '22023';
  end if;

  if eclesia.mes_fechado(new.pessoa_juridica_id, new.data) then
    raise exception 'O mês desta data está fechado para o CNPJ.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger lancamentos_validacao before insert or update on public.lancamentos
  for each row execute function eclesia.validar_lancamento();

-- Nível do usuário logado no financeiro da unidade de um lançamento.
create function eclesia.nivel_no_lancamento(p_lancamento_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select eclesia.nivel_permissao(l.unidade_id, 'financeiro')
    from public.lancamentos l where l.id = p_lancamento_id
  ), 0)::smallint;
$$;

-- Lançamento ativo e com o mês aberto (pode receber ou perder comprovantes)?
create function eclesia.lancamento_editavel(p_lancamento_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lancamentos l
    where l.id = p_lancamento_id
      and l.situacao = 'ativo'
      and not eclesia.mes_fechado(l.pessoa_juridica_id, l.data)
  );
$$;

-- -----------------------------------------------------------------------------
-- Comprovantes (o arquivo fica no Storage; aqui ficam os dados)
-- -----------------------------------------------------------------------------
create table public.lancamento_anexos (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  lancamento_id uuid not null,
  caminho text not null unique,
  nome_arquivo text not null check (char_length(nome_arquivo) between 1 and 200),
  tipo_mime text not null check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamanho integer not null check (tamanho between 1 and 5242880),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'removido')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (caminho like organizacao_id::text || '/' || lancamento_id::text || '/%'),
  foreign key (lancamento_id, organizacao_id) references public.lancamentos (id, organizacao_id)
);
create index lancamento_anexos_lancamento_idx on public.lancamento_anexos (lancamento_id);

create function eclesia.validar_anexo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'ativo';
  elsif (new.lancamento_id, new.caminho, new.nome_arquivo, new.tipo_mime, new.tamanho)
        is distinct from (old.lancamento_id, old.caminho, old.nome_arquivo, old.tipo_mime, old.tamanho)
        or old.situacao = 'removido' then
    raise exception 'O comprovante só pode ser marcado como removido.' using errcode = '42501';
  end if;
  if not eclesia.lancamento_editavel(new.lancamento_id) then
    raise exception 'O lançamento está cancelado ou o mês está fechado.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger lancamento_anexos_validacao before insert or update on public.lancamento_anexos
  for each row execute function eclesia.validar_anexo();

-- -----------------------------------------------------------------------------
-- Carimbos, trava de organização, sem exclusão e auditoria
-- -----------------------------------------------------------------------------
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'categorias_financeiras', 'contas_financeiras', 'fechamentos_mensais', 'lancamentos', 'lancamento_anexos'
  ] loop
    execute format('create trigger %I before insert or update on public.%I
                      for each row execute function eclesia.carimbar_registro()', v_tabela || '_carimbo', v_tabela);
    execute format('create trigger %I before update on public.%I
                      for each row execute function eclesia.impedir_troca_de_organizacao()', v_tabela || '_trava_organizacao', v_tabela);
    execute format('create trigger %I before delete on public.%I
                      for each row execute function eclesia.impedir_exclusao()', v_tabela || '_sem_exclusao', v_tabela);
    execute format('create trigger %I after insert or update or delete on public.%I
                      for each row execute function eclesia.registrar_auditoria()', v_tabela || '_auditoria', v_tabela);
  end loop;
end;
$$;

-- A validação da conta roda depois do carimbo (ordem alfabética dos gatilhos).
create trigger contas_financeiras_validacao before update on public.contas_financeiras
  for each row execute function eclesia.validar_conta();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.categorias_financeiras enable row level security;
alter table public.contas_financeiras enable row level security;
alter table public.fechamentos_mensais enable row level security;
alter table public.lancamentos enable row level security;
alter table public.lancamento_anexos enable row level security;

create policy "categorias: quem usa o financeiro le" on public.categorias_financeiras
  for select to authenticated
  using (eclesia.nivel_maximo(organizacao_id, 'financeiro') >= 1);
create policy "categorias: administracao do financeiro cria" on public.categorias_financeiras
  for insert to authenticated
  with check (eclesia.nivel_maximo(organizacao_id, 'financeiro') >= 3);
create policy "categorias: administracao do financeiro edita" on public.categorias_financeiras
  for update to authenticated
  using (eclesia.nivel_maximo(organizacao_id, 'financeiro') >= 3)
  with check (eclesia.nivel_maximo(organizacao_id, 'financeiro') >= 3);

create policy "contas: leitura conforme o CNPJ" on public.contas_financeiras
  for select to authenticated
  using (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 1);
create policy "contas: administracao do financeiro no CNPJ cria" on public.contas_financeiras
  for insert to authenticated
  with check (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 3);
create policy "contas: administracao do financeiro no CNPJ edita" on public.contas_financeiras
  for update to authenticated
  using (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 3)
  with check (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 3);

create policy "fechamentos: leitura conforme o CNPJ" on public.fechamentos_mensais
  for select to authenticated
  using (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 1);
create policy "fechamentos: administracao do financeiro no CNPJ fecha" on public.fechamentos_mensais
  for insert to authenticated
  with check (eclesia.nivel_no_cnpj(pessoa_juridica_id, 'financeiro') >= 3);

create policy "lancamentos: leitura conforme a unidade" on public.lancamentos
  for select to authenticated
  using (eclesia.nivel_permissao(unidade_id, 'financeiro') >= 1);
create policy "lancamentos: edicao do financeiro na unidade cria" on public.lancamentos
  for insert to authenticated
  with check (eclesia.nivel_permissao(unidade_id, 'financeiro') >= 2);
create policy "lancamentos: edicao do financeiro na unidade altera" on public.lancamentos
  for update to authenticated
  using (eclesia.nivel_permissao(unidade_id, 'financeiro') >= 2)
  with check (eclesia.nivel_permissao(unidade_id, 'financeiro') >= 2);

create policy "anexos: leitura conforme o lancamento" on public.lancamento_anexos
  for select to authenticated
  using (eclesia.nivel_no_lancamento(lancamento_id) >= 1);
create policy "anexos: edicao do financeiro anexa" on public.lancamento_anexos
  for insert to authenticated
  with check (eclesia.nivel_no_lancamento(lancamento_id) >= 2);
create policy "anexos: edicao do financeiro remove" on public.lancamento_anexos
  for update to authenticated
  using (eclesia.nivel_no_lancamento(lancamento_id) >= 2)
  with check (eclesia.nivel_no_lancamento(lancamento_id) >= 2);

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos, por coluna)
-- -----------------------------------------------------------------------------
grant select on public.categorias_financeiras to authenticated;
grant insert (organizacao_id, tipo, nome, situacao) on public.categorias_financeiras to authenticated;
grant update (nome, situacao) on public.categorias_financeiras to authenticated;

grant select on public.contas_financeiras to authenticated;
grant insert (organizacao_id, pessoa_juridica_id, nome, tipo, banco, agencia, numero_conta, saldo_inicial,
              data_saldo_inicial, situacao)
  on public.contas_financeiras to authenticated;
grant update (nome, tipo, banco, agencia, numero_conta, saldo_inicial, data_saldo_inicial, situacao)
  on public.contas_financeiras to authenticated;

grant select on public.fechamentos_mensais to authenticated;
grant insert (organizacao_id, pessoa_juridica_id, competencia) on public.fechamentos_mensais to authenticated;

grant select on public.lancamentos to authenticated;
grant insert (organizacao_id, unidade_id, conta_id, categoria_id, tipo, data, descricao, valor,
              forma_pagamento, documento, observacao)
  on public.lancamentos to authenticated;
grant update (unidade_id, conta_id, categoria_id, tipo, data, descricao, valor, forma_pagamento,
              documento, observacao, situacao, motivo_cancelamento)
  on public.lancamentos to authenticated;

grant select on public.lancamento_anexos to authenticated;
grant insert (organizacao_id, lancamento_id, caminho, nome_arquivo, tipo_mime, tamanho)
  on public.lancamento_anexos to authenticated;
grant update (situacao) on public.lancamento_anexos to authenticated;

-- -----------------------------------------------------------------------------
-- Funções da API
-- -----------------------------------------------------------------------------

-- Reabrir um mês fechado: só o administrador da organização, com motivo.
create function public.reabrir_fechamento(p_fechamento_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organizacao_id uuid;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  select f.organizacao_id into v_organizacao_id
  from public.fechamentos_mensais f
  where f.id = p_fechamento_id and f.situacao = 'fechado';
  if v_organizacao_id is null or not eclesia.eh_admin_organizacao(v_organizacao_id) then
    raise exception 'Fechamento não encontrado ou sem permissão para reabrir.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Informe o motivo da reabertura (mínimo de 5 caracteres).' using errcode = '22023';
  end if;
  update public.fechamentos_mensais
  set situacao = 'reaberto', motivo_reabertura = v_motivo, reaberto_em = now(), reaberto_por = (select auth.uid())
  where id = p_fechamento_id;
end;
$$;

-- Totais por CNPJ, unidade, categoria e tipo no período. Roda com a permissão
-- de quem chama (RLS): cada um vê só os totais das unidades a que tem acesso.
-- Valores voltam como texto para não passar por ponto flutuante.
create function public.resumo_financeiro(p_organizacao_id uuid, p_inicio date, p_fim date)
returns table (pessoa_juridica_id uuid, unidade_id uuid, categoria_id uuid, tipo text, total text, quantidade bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.pessoa_juridica_id, l.unidade_id, l.categoria_id, l.tipo, sum(l.valor)::text, count(*)
  from public.lancamentos l
  where l.organizacao_id = p_organizacao_id
    and l.situacao = 'ativo'
    and l.data between p_inicio and p_fim
  group by l.pessoa_juridica_id, l.unidade_id, l.categoria_id, l.tipo;
$$;

-- Saldo de cada conta visível até uma data (saldo inicial + receitas - despesas).
-- Também com a permissão de quem chama: considera só os lançamentos que ele vê.
create function public.saldos_contas(p_organizacao_id uuid, p_ate date)
returns table (conta_id uuid, saldo text, lancamentos_considerados bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         (c.saldo_inicial + coalesce(sum(case when l.tipo = 'receita' then l.valor else -l.valor end), 0))::text,
         count(l.id)
  from public.contas_financeiras c
  left join public.lancamentos l
    on l.conta_id = c.id and l.situacao = 'ativo' and l.data <= p_ate
  where c.organizacao_id = p_organizacao_id
  group by c.id, c.saldo_inicial;
$$;

-- CNPJs em que o usuário logado tem pelo menos um nível num módulo (para telas).
create function public.meus_cnpjs_com_nivel(p_organizacao_id uuid, p_modulo text, p_nivel_minimo int)
returns table (pessoa_juridica_id uuid, nivel smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select pj.id, eclesia.nivel_no_cnpj(pj.id, p_modulo)
  from public.pessoas_juridicas pj
  where pj.organizacao_id = p_organizacao_id
    and eclesia.nivel_no_cnpj(pj.id, p_modulo) >= p_nivel_minimo;
$$;

revoke all on function public.meus_cnpjs_com_nivel(uuid, text, int) from public, anon;
grant execute on function public.meus_cnpjs_com_nivel(uuid, text, int) to authenticated;

revoke all on function public.reabrir_fechamento(uuid, text) from public, anon;
revoke all on function public.resumo_financeiro(uuid, date, date) from public, anon;
revoke all on function public.saldos_contas(uuid, date) from public, anon;
grant execute on function public.reabrir_fechamento(uuid, text) to authenticated;
grant execute on function public.resumo_financeiro(uuid, date, date) to authenticated;
grant execute on function public.saldos_contas(uuid, date) to authenticated;

revoke all on function
  eclesia.nivel_maximo(uuid, text),
  eclesia.nivel_no_cnpj(uuid, text),
  eclesia.mes_fechado(uuid, date),
  eclesia.nivel_no_lancamento(uuid),
  eclesia.lancamento_editavel(uuid),
  eclesia.validar_fechamento(),
  eclesia.validar_conta(),
  eclesia.validar_lancamento(),
  eclesia.validar_anexo()
from public;
grant execute on function
  eclesia.nivel_maximo(uuid, text),
  eclesia.nivel_no_cnpj(uuid, text),
  eclesia.mes_fechado(uuid, date),
  eclesia.nivel_no_lancamento(uuid),
  eclesia.lancamento_editavel(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: bucket privado de comprovantes
-- Caminho: {organizacao_id}/{lancamento_id}/{nome}. Ler exige ver o lançamento;
-- enviar exige edição no financeiro da unidade, lançamento ativo e mês aberto.
-- Não há política de alteração nem de exclusão: o arquivo enviado fica guardado.
-- -----------------------------------------------------------------------------
create function eclesia.lancamento_do_caminho(p_caminho text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := split_part(coalesce(p_caminho, ''), '/', 2);
begin
  if v !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  return v::uuid;
end;
$$;

create function eclesia.pode_acessar_comprovante(p_caminho text, p_nivel_minimo int)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lancamento_id uuid := eclesia.lancamento_do_caminho(p_caminho);
  v_organizacao_id uuid;
begin
  if v_lancamento_id is null then return false; end if;
  select l.organizacao_id into v_organizacao_id from public.lancamentos l where l.id = v_lancamento_id;
  if v_organizacao_id is null or split_part(p_caminho, '/', 1) <> v_organizacao_id::text then return false; end if;
  if eclesia.nivel_no_lancamento(v_lancamento_id) < p_nivel_minimo then return false; end if;
  if p_nivel_minimo >= 2 and not eclesia.lancamento_editavel(v_lancamento_id) then return false; end if;
  return true;
end;
$$;

revoke all on function eclesia.lancamento_do_caminho(text), eclesia.pode_acessar_comprovante(text, int) from public;
grant execute on function eclesia.lancamento_do_caminho(text), eclesia.pode_acessar_comprovante(text, int) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "comprovantes: leitura conforme o lancamento" on storage.objects
  for select to authenticated
  using (bucket_id = 'comprovantes' and eclesia.pode_acessar_comprovante(name, 1));
create policy "comprovantes: envio com edicao no financeiro" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'comprovantes' and eclesia.pode_acessar_comprovante(name, 2));
