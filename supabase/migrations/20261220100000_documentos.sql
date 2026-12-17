-- =============================================================================
-- Eclésia Gestão — Fase 6 — Migration 11: documentos e licenças
--
-- Documentos da organização (alvarás, AVCB, estatutos, atas, certidões...),
-- cada um de uma UNIDADE ou de um CNPJ, com versões (renovações) e arquivos
-- num bucket privado.
--
-- Decisões com o Carlos (17/12/2026):
-- - O documento pertence a uma unidade ou a um CNPJ (nunca os dois, e não muda).
-- - Renovação cria uma nova versão com arquivos e validade próprios; a anterior
--   fica no histórico como substituída e deixa de contar para o vencimento.
--   Nada é apagado.
-- - Tipos num catálogo da organização, cada um com validade padrão em dias,
--   meses ou anos (ou sem validade); a versão pode ajustar a validade.
-- - Um ou mais arquivos por versão, PDF, JPG ou PNG, até 10 MB cada.
--
-- Vencimento: calculado pelo banco (emissão + validade) e copiado para o
-- documento (vence_em da versão vigente), para listar e filtrar vencimentos.
-- Os avisos de 60, 30 e 15 dias ficam para o módulo de Notificações.
--
-- Permissões (módulo "documentos"):
-- - Documento de unidade: nível na unidade. Documento de CNPJ: maior nível
--   entre as unidades ligadas ao CNPJ (o admin da organização tem todos).
-- - Consulta (1): vê documentos, versões e arquivos.
-- - Edição (2): cadastra documentos, registra versões, envia e remove arquivos,
--   arquiva e reativa.
-- - Catálogo de tipos: administração (3) em alguma unidade.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

-- Nível no módulo de documentos para um documento de unidade ou de CNPJ.
create function eclesia.nivel_documento(p_unidade_id uuid, p_pessoa_juridica_id uuid)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_unidade_id is not null then
    return eclesia.nivel_permissao(p_unidade_id, 'documentos');
  end if;
  if p_pessoa_juridica_id is not null then
    return eclesia.nivel_no_cnpj(p_pessoa_juridica_id, 'documentos');
  end if;
  return 0;
end;
$$;

-- Nível no documento (pelo id).
create function eclesia.nivel_no_documento(p_documento_id uuid)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return coalesce((select eclesia.nivel_documento(d.unidade_id, d.pessoa_juridica_id)
                   from public.documentos d where d.id = p_documento_id), 0);
end;
$$;

-- Data de vencimento: emissão + validade (null = sem validade).
create function eclesia.vencimento(p_emitido_em date, p_quantidade integer, p_unidade text)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when p_quantidade is null or p_unidade is null then null
    when p_unidade = 'dias' then p_emitido_em + p_quantidade
    when p_unidade = 'meses' then (p_emitido_em + make_interval(months => p_quantidade))::date
    else (p_emitido_em + make_interval(years => p_quantidade))::date
  end
$$;

-- -----------------------------------------------------------------------------
-- Tipos de documento (catálogo da organização)
-- -----------------------------------------------------------------------------
create table public.tipos_documento (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  validade_quantidade integer check (validade_quantidade is null or validade_quantidade between 1 and 3650),
  validade_unidade text check (validade_unidade is null or validade_unidade in ('dias', 'meses', 'anos')),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'inativo')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  check ((validade_quantidade is null) = (validade_unidade is null))
);
create unique index tipos_documento_nome_unico on public.tipos_documento (organizacao_id, lower(trim(nome)));

-- -----------------------------------------------------------------------------
-- Documentos
-- -----------------------------------------------------------------------------
create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  tipo_id uuid not null,
  titulo text not null check (char_length(trim(titulo)) between 3 and 160),
  unidade_id uuid,
  pessoa_juridica_id uuid,
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'arquivado')),
  motivo_arquivamento text check (motivo_arquivamento is null or char_length(motivo_arquivamento) between 5 and 500),
  -- Mantidos pelo banco a partir da versão vigente.
  versao_atual integer not null default 0,
  emitido_em date,
  vence_em date,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  check ((unidade_id is null) <> (pessoa_juridica_id is null)),
  check (situacao <> 'arquivado' or motivo_arquivamento is not null),
  foreign key (tipo_id, organizacao_id) references public.tipos_documento (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id),
  foreign key (pessoa_juridica_id, organizacao_id) references public.pessoas_juridicas (id, organizacao_id)
);
create index documentos_organizacao_idx on public.documentos (organizacao_id, situacao, vence_em);
create index documentos_unidade_idx on public.documentos (unidade_id) where unidade_id is not null;
create index documentos_cnpj_idx on public.documentos (pessoa_juridica_id) where pessoa_juridica_id is not null;
create index documentos_tipo_idx on public.documentos (tipo_id);

create function eclesia.validar_documento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'ativo';
    new.motivo_arquivamento := null;
    new.versao_atual := 0;
    new.emitido_em := null;
    new.vence_em := null;
    if not exists (select 1 from public.tipos_documento t where t.id = new.tipo_id and t.situacao = 'ativo') then
      raise exception 'O tipo de documento está inativo.' using errcode = '22023';
    end if;
    if new.unidade_id is not null and not exists (select 1 from public.unidades u where u.id = new.unidade_id and u.situacao = 'ativa') then
      raise exception 'A unidade está inativa.' using errcode = '22023';
    end if;
  else
    if new.unidade_id is distinct from old.unidade_id or new.pessoa_juridica_id is distinct from old.pessoa_juridica_id then
      raise exception 'A unidade ou o CNPJ do documento não mudam. Cadastre outro documento.' using errcode = '22023';
    end if;
    if new.tipo_id is distinct from old.tipo_id
       and not exists (select 1 from public.tipos_documento t where t.id = new.tipo_id and t.situacao = 'ativo') then
      raise exception 'O tipo de documento está inativo.' using errcode = '22023';
    end if;
    if new.situacao = 'ativo' then
      new.motivo_arquivamento := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger documentos_validacao before insert or update on public.documentos
  for each row execute function eclesia.validar_documento();

-- -----------------------------------------------------------------------------
-- Versões (cada renovação é uma versão; nada é apagado)
-- -----------------------------------------------------------------------------
create table public.documento_versoes (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  documento_id uuid not null,
  numero integer not null,
  emitido_em date not null check (emitido_em >= date '1900-01-01'),
  validade_quantidade integer check (validade_quantidade is null or validade_quantidade between 1 and 3650),
  validade_unidade text check (validade_unidade is null or validade_unidade in ('dias', 'meses', 'anos')),
  vence_em date,
  numero_documento text check (numero_documento is null or char_length(numero_documento) <= 80),
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  situacao text not null default 'vigente' check (situacao in ('vigente', 'substituida')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (id, organizacao_id),
  unique (documento_id, numero),
  check ((validade_quantidade is null) = (validade_unidade is null)),
  foreign key (documento_id, organizacao_id) references public.documentos (id, organizacao_id)
);
create unique index documento_versoes_uma_vigente on public.documento_versoes (documento_id) where situacao = 'vigente';

create function eclesia.validar_versao_documento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_situacao text;
begin
  if tg_op = 'INSERT' then
    select d.situacao into v_situacao from public.documentos d where d.id = new.documento_id for update;
    if v_situacao is distinct from 'ativo' then
      raise exception 'Documento arquivado não recebe novas versões. Reative-o antes.' using errcode = '22023';
    end if;
    if new.emitido_em > eclesia.hoje() then
      raise exception 'A data de emissão não pode ser no futuro.' using errcode = '22023';
    end if;
    new.numero := coalesce((select max(v.numero) from public.documento_versoes v where v.documento_id = new.documento_id), 0) + 1;
    new.vence_em := eclesia.vencimento(new.emitido_em, new.validade_quantidade, new.validade_unidade);
    new.situacao := 'vigente';
    -- A anterior deixa de valer (fica no histórico).
    update public.documento_versoes set situacao = 'substituida'
    where documento_id = new.documento_id and situacao = 'vigente';
    return new;
  end if;
  -- Versão não muda; a única alteração é o banco marcá-la como substituída.
  if old.situacao = 'vigente' and new.situacao = 'substituida'
     and (to_jsonb(new) - array['situacao', 'atualizado_em', 'atualizado_por'])
         = (to_jsonb(old) - array['situacao', 'atualizado_em', 'atualizado_por']) then
    return new;
  end if;
  raise exception 'A versão registrada não muda. Para corrigir, registre uma nova versão.' using errcode = '22023';
end;
$$;
create trigger documento_versoes_validacao before insert or update on public.documento_versoes
  for each row execute function eclesia.validar_versao_documento();

-- Copia a versão vigente para o documento.
create function eclesia.atualizar_documento_pela_versao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documentos
  set versao_atual = new.numero, emitido_em = new.emitido_em, vence_em = new.vence_em
  where id = new.documento_id;
  return null;
end;
$$;
create trigger documento_versoes_atualiza_documento after insert on public.documento_versoes
  for each row execute function eclesia.atualizar_documento_pela_versao();

-- -----------------------------------------------------------------------------
-- Arquivos (o arquivo fica no Storage; aqui ficam os dados)
-- Caminho: {organizacao_id}/{documento_id}/{versao_id}/{nome}
-- -----------------------------------------------------------------------------
create table public.documento_arquivos (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  documento_id uuid not null,
  versao_id uuid not null,
  caminho text not null unique,
  nome_arquivo text not null check (char_length(nome_arquivo) between 1 and 200),
  tipo_mime text not null check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png')),
  tamanho integer not null check (tamanho between 1 and 10485760),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'removido')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (caminho like organizacao_id::text || '/' || documento_id::text || '/' || versao_id::text || '/%'),
  foreign key (documento_id, organizacao_id) references public.documentos (id, organizacao_id),
  foreign key (versao_id, organizacao_id) references public.documento_versoes (id, organizacao_id)
);
create index documento_arquivos_versao_idx on public.documento_arquivos (versao_id);

create function eclesia.validar_arquivo_documento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and ((new.documento_id, new.versao_id, new.caminho, new.nome_arquivo, new.tipo_mime, new.tamanho)
        is distinct from (old.documento_id, old.versao_id, old.caminho, old.nome_arquivo, old.tipo_mime, old.tamanho)
        or old.situacao = 'removido') then
    raise exception 'O arquivo só pode ser marcado como removido.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.situacao := 'ativo';
  end if;
  -- Só a versão vigente de um documento ativo recebe ou perde arquivos.
  if not exists (
    select 1 from public.documento_versoes v join public.documentos d on d.id = v.documento_id
    where v.id = new.versao_id and v.documento_id = new.documento_id and v.situacao = 'vigente' and d.situacao = 'ativo'
  ) then
    raise exception 'Só a versão vigente de um documento ativo recebe ou perde arquivos.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger documento_arquivos_validacao before insert or update on public.documento_arquivos
  for each row execute function eclesia.validar_arquivo_documento();

-- -----------------------------------------------------------------------------
-- Carimbos, trava de organização, sem exclusão e auditoria
-- (documentos de organização não têm dado pessoal: auditoria completa)
-- -----------------------------------------------------------------------------
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['tipos_documento', 'documentos', 'documento_versoes', 'documento_arquivos'] loop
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

-- -----------------------------------------------------------------------------
-- RLS e privilégios
-- -----------------------------------------------------------------------------
alter table public.tipos_documento enable row level security;
alter table public.documentos enable row level security;
alter table public.documento_versoes enable row level security;
alter table public.documento_arquivos enable row level security;

create policy "tipos: quem usa documentos le" on public.tipos_documento
  for select to authenticated using (eclesia.nivel_maximo(organizacao_id, 'documentos') >= 1);
create policy "tipos: administracao de documentos cria" on public.tipos_documento
  for insert to authenticated with check (eclesia.nivel_maximo(organizacao_id, 'documentos') >= 3);
create policy "tipos: administracao de documentos edita" on public.tipos_documento
  for update to authenticated
  using (eclesia.nivel_maximo(organizacao_id, 'documentos') >= 3)
  with check (eclesia.nivel_maximo(organizacao_id, 'documentos') >= 3);

create policy "documentos: consulta le" on public.documentos
  for select to authenticated using (eclesia.nivel_documento(unidade_id, pessoa_juridica_id) >= 1);
create policy "documentos: edicao cria" on public.documentos
  for insert to authenticated with check (eclesia.nivel_documento(unidade_id, pessoa_juridica_id) >= 2);
create policy "documentos: edicao altera" on public.documentos
  for update to authenticated
  using (eclesia.nivel_documento(unidade_id, pessoa_juridica_id) >= 2)
  with check (eclesia.nivel_documento(unidade_id, pessoa_juridica_id) >= 2);

create policy "versoes: consulta do documento le" on public.documento_versoes
  for select to authenticated using (eclesia.nivel_no_documento(documento_id) >= 1);
create policy "versoes: edicao do documento registra" on public.documento_versoes
  for insert to authenticated with check (eclesia.nivel_no_documento(documento_id) >= 2);

create policy "arquivos: consulta do documento le" on public.documento_arquivos
  for select to authenticated using (eclesia.nivel_no_documento(documento_id) >= 1);
create policy "arquivos: edicao do documento envia" on public.documento_arquivos
  for insert to authenticated with check (eclesia.nivel_no_documento(documento_id) >= 2);
create policy "arquivos: edicao do documento remove" on public.documento_arquivos
  for update to authenticated
  using (eclesia.nivel_no_documento(documento_id) >= 2)
  with check (eclesia.nivel_no_documento(documento_id) >= 2);

grant select on public.tipos_documento to authenticated;
grant insert (organizacao_id, nome, validade_quantidade, validade_unidade) on public.tipos_documento to authenticated;
grant update (nome, validade_quantidade, validade_unidade, situacao) on public.tipos_documento to authenticated;

grant select on public.documentos to authenticated;
grant insert (organizacao_id, tipo_id, titulo, unidade_id, pessoa_juridica_id, observacoes) on public.documentos to authenticated;
grant update (tipo_id, titulo, observacoes, situacao, motivo_arquivamento) on public.documentos to authenticated;

grant select on public.documento_versoes to authenticated;
grant insert (organizacao_id, documento_id, emitido_em, validade_quantidade, validade_unidade, numero_documento, observacoes)
  on public.documento_versoes to authenticated;

grant select on public.documento_arquivos to authenticated;
grant insert (organizacao_id, documento_id, versao_id, caminho, nome_arquivo, tipo_mime, tamanho) on public.documento_arquivos to authenticated;
grant update (situacao) on public.documento_arquivos to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: bucket privado de documentos
-- Ler exige consulta no documento; enviar exige edição, versão vigente de
-- documento ativo e o arquivo já registrado em documento_arquivos.
-- Não há política de alteração nem de exclusão: o arquivo enviado fica guardado.
-- -----------------------------------------------------------------------------
create function eclesia.pode_acessar_arquivo_documento(p_caminho text, p_nivel_minimo int)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_partes text[] := string_to_array(coalesce(p_caminho, ''), '/');
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_documento public.documentos;
begin
  if cardinality(v_partes) <> 4 or v_partes[1] !~ v_uuid or v_partes[2] !~ v_uuid or v_partes[3] !~ v_uuid then
    return false;
  end if;
  select * into v_documento from public.documentos d where d.id = v_partes[2]::uuid;
  if v_documento.id is null or v_documento.organizacao_id::text <> v_partes[1] then return false; end if;
  if not exists (select 1 from public.documento_versoes v where v.id = v_partes[3]::uuid and v.documento_id = v_documento.id) then
    return false;
  end if;
  if eclesia.nivel_documento(v_documento.unidade_id, v_documento.pessoa_juridica_id) < p_nivel_minimo then return false; end if;
  if p_nivel_minimo >= 2 and not exists (
       select 1 from public.documento_arquivos a
       join public.documento_versoes v on v.id = a.versao_id
       where a.caminho = p_caminho and a.situacao = 'ativo' and v.situacao = 'vigente' and v_documento.situacao = 'ativo') then
    return false;
  end if;
  return true;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "documentos: leitura conforme o documento" on storage.objects
  for select to authenticated
  using (bucket_id = 'documentos' and eclesia.pode_acessar_arquivo_documento(name, 1));
create policy "documentos: envio com edicao no documento" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documentos' and eclesia.pode_acessar_arquivo_documento(name, 2));

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  eclesia.nivel_documento(uuid, uuid),
  eclesia.nivel_no_documento(uuid),
  eclesia.vencimento(date, integer, text),
  eclesia.validar_documento(),
  eclesia.validar_versao_documento(),
  eclesia.atualizar_documento_pela_versao(),
  eclesia.validar_arquivo_documento(),
  eclesia.pode_acessar_arquivo_documento(text, int)
from public;
grant execute on function
  eclesia.nivel_documento(uuid, uuid),
  eclesia.nivel_no_documento(uuid),
  eclesia.vencimento(date, integer, text),
  eclesia.pode_acessar_arquivo_documento(text, int)
to authenticated;
