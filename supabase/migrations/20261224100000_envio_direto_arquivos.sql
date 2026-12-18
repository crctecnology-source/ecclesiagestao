-- =============================================================================
-- Eclésia Gestão — Preparação para publicação — Migration 15: envio direto de arquivos
--
-- Motivo (Carlos, 18/12/2026: hospedagem na Vercel): a Vercel limita cada
-- requisição a 4,5 MB, e documentos chegam a 10 MB. Os arquivos passam a ir do
-- navegador direto para o Storage privado do Supabase:
--
-- 1. O servidor (com a sessão do usuário) registra o arquivo como "pendente";
--    o banco confere permissão, versão vigente / lançamento editável e limites.
-- 2. O servidor pede ao Storage um link de envio assinado para aquele caminho;
--    a política do Storage só aceita caminho com registro pendente.
-- 3. O navegador envia o arquivo pelo link (sem passar pela Vercel). O Storage
--    aplica o tamanho máximo e os tipos aceitos do bucket.
-- 4. O servidor confere o conteúdo (assinatura do arquivo) e ativa o registro;
--    o banco só ativa se o objeto existe com o mesmo tamanho e tipo.
--
-- Arquivo pendente não aparece nas telas. Os já enviados continuam ativos.
-- =============================================================================

-- Objeto enviado ao Storage confere com o registro (tamanho e tipo)?
create function eclesia.objeto_confere(p_bucket text, p_caminho text, p_tamanho bigint, p_tipo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from storage.objects o
    where o.bucket_id = p_bucket
      and o.name = p_caminho
      and (o.metadata ->> 'size')::bigint = p_tamanho
      and o.metadata ->> 'mimetype' = p_tipo
  );
$$;
revoke all on function eclesia.objeto_confere(text, text, bigint, text) from public;

-- -----------------------------------------------------------------------------
-- Arquivos de documentos
-- -----------------------------------------------------------------------------
alter table public.documento_arquivos drop constraint documento_arquivos_situacao_check;
alter table public.documento_arquivos alter column situacao set default 'pendente';
alter table public.documento_arquivos add constraint documento_arquivos_situacao_check check (situacao in ('pendente', 'ativo', 'removido'));

create or replace function eclesia.validar_arquivo_documento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'pendente';
  else
    if (new.documento_id, new.versao_id, new.caminho, new.nome_arquivo, new.tipo_mime, new.tamanho)
         is distinct from (old.documento_id, old.versao_id, old.caminho, old.nome_arquivo, old.tipo_mime, old.tamanho)
       or old.situacao = 'removido'
       or (old.situacao = 'ativo' and new.situacao <> 'removido' and new.situacao <> 'ativo') then
      raise exception 'O arquivo só pode ser ativado (depois do envio) ou marcado como removido.' using errcode = '42501';
    end if;
    if old.situacao = 'pendente' and new.situacao = 'ativo'
       and not eclesia.objeto_confere('documentos', new.caminho, new.tamanho, new.tipo_mime) then
      raise exception 'O arquivo não chegou ao armazenamento ou não confere com o registro.' using errcode = '22023';
    end if;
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

-- Envio (nível 2) só para caminho com registro pendente.
create or replace function eclesia.pode_acessar_arquivo_documento(p_caminho text, p_nivel_minimo int)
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
       where a.caminho = p_caminho and a.situacao = 'pendente' and v.situacao = 'vigente' and v_documento.situacao = 'ativo') then
    return false;
  end if;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- Comprovantes do financeiro
-- -----------------------------------------------------------------------------
alter table public.lancamento_anexos drop constraint lancamento_anexos_situacao_check;
alter table public.lancamento_anexos alter column situacao set default 'pendente';
alter table public.lancamento_anexos add constraint lancamento_anexos_situacao_check check (situacao in ('pendente', 'ativo', 'removido'));

create or replace function eclesia.validar_anexo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.situacao := 'pendente';
  else
    if (new.lancamento_id, new.caminho, new.nome_arquivo, new.tipo_mime, new.tamanho)
         is distinct from (old.lancamento_id, old.caminho, old.nome_arquivo, old.tipo_mime, old.tamanho)
       or old.situacao = 'removido'
       or (old.situacao = 'ativo' and new.situacao <> 'removido' and new.situacao <> 'ativo') then
      raise exception 'O comprovante só pode ser ativado (depois do envio) ou marcado como removido.' using errcode = '42501';
    end if;
    if old.situacao = 'pendente' and new.situacao = 'ativo'
       and not eclesia.objeto_confere('comprovantes', new.caminho, new.tamanho, new.tipo_mime) then
      raise exception 'O arquivo não chegou ao armazenamento ou não confere com o registro.' using errcode = '22023';
    end if;
  end if;
  if not eclesia.lancamento_editavel(new.lancamento_id) then
    raise exception 'O lançamento está cancelado ou o mês está fechado.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Envio (nível 2) passa a exigir o registro pendente do comprovante.
create or replace function eclesia.pode_acessar_comprovante(p_caminho text, p_nivel_minimo int)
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
  if p_nivel_minimo >= 2 and not exists (
       select 1 from public.lancamento_anexos a where a.caminho = p_caminho and a.situacao = 'pendente') then
    return false;
  end if;
  return true;
end;
$$;
