-- =============================================================================
-- Eclésia Gestão — Fase 9 — Migration 14: relatório de membros
--
-- Decisões com o Carlos (18/12/2026):
-- - Relatório de membros na tela, para imprimir e em CSV.
-- - Vê o relatório de uma unidade quem tem acesso a "relatorios" (1) e consulta
--   em "membros" (1) nela. Cada um vê só as unidades que já pode ver.
-- - Totais por unidade para quem consulta; listas com nomes só para quem edita
--   membros (2) na unidade, e só com nome, data do evento e unidade (sem CPF,
--   telefone, e-mail ou endereço; aniversário só dia e mês).
--
-- Só funções de leitura (security definer, sem gravação). Os totais usam dados
-- pessoais (data de batismo) apenas de forma agregada.
-- =============================================================================

-- Unidades da organização que entram no relatório para o usuário logado.
create function eclesia.unidades_do_relatorio_de_membros(p_organizacao_id uuid, p_nivel_membros smallint)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from public.unidades u
  where u.organizacao_id = p_organizacao_id
    and eclesia.nivel_permissao(u.id, 'relatorios') >= 1
    and eclesia.nivel_permissao(u.id, 'membros') >= p_nivel_membros;
$$;

create function eclesia.validar_periodo(p_inicio date, p_fim date)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_inicio is null or p_fim is null or p_inicio > p_fim then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_fim - p_inicio > 3660 then
    raise exception 'O período pode ter no máximo 10 anos.' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Totais por unidade
-- -----------------------------------------------------------------------------
-- Situação atual (ativos, inativos, transferidos) e movimentos no período:
-- entradas (membro desde), saídas (inativação ou transferência para outra
-- igreja), transferências entre unidades recebidas e enviadas, e batismos.
create function public.relatorio_membros_resumo(p_organizacao_id uuid, p_inicio date, p_fim date)
returns table (
  unidade_id uuid, unidade text, igreja text,
  ativos integer, inativos integer, transferidos integer,
  entradas integer, saidas integer, recebidos integer, enviados integer, batizados integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform eclesia.validar_periodo(p_inicio, p_fim);
  return query
  with alvo as (
    select * from eclesia.unidades_do_relatorio_de_membros(p_organizacao_id, 1::smallint) as id
  )
  select u.id, u.nome, i.nome,
    (select count(*)::integer from public.membros m where m.unidade_id = u.id and m.situacao = 'ativo'),
    (select count(*)::integer from public.membros m where m.unidade_id = u.id and m.situacao = 'inativo'),
    (select count(*)::integer from public.membros m where m.unidade_id = u.id and m.situacao = 'transferido'),
    (select count(*)::integer from public.membros m where m.unidade_id = u.id and m.membro_desde between p_inicio and p_fim),
    (select count(*)::integer from public.membros_situacoes s join public.membros m on m.id = s.membro_id
      where m.unidade_id = u.id and s.situacao_nova in ('inativo', 'transferido')
        and (s.criado_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim),
    (select count(*)::integer from public.transferencias_membros t
      where t.unidade_destino_id = u.id and t.tipo = 'interna' and t.situacao = 'concluida' and t.data_transferencia between p_inicio and p_fim),
    (select count(*)::integer from public.transferencias_membros t
      where t.unidade_origem_id = u.id and t.tipo = 'interna' and t.situacao = 'concluida' and t.data_transferencia between p_inicio and p_fim),
    (select count(*)::integer from public.membros_dados_pessoais d join public.membros m on m.id = d.membro_id
      where m.unidade_id = u.id and d.data_batismo between p_inicio and p_fim)
  from public.unidades u
  join public.igrejas i on i.id = u.igreja_id
  where u.id in (select alvo.id from alvo)
  order by i.nome, u.nome;
end;
$$;

-- Membros ativos em cada função ministerial em exercício hoje, por unidade.
create function public.relatorio_membros_funcoes(p_organizacao_id uuid)
returns table (unidade_id uuid, unidade text, funcao text, total integer)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome, f.nome, count(distinct mf.membro_id)::integer
  from public.membro_funcoes mf
  join public.membros m on m.id = mf.membro_id and m.situacao = 'ativo'
  join public.funcoes_ministeriais f on f.id = mf.funcao_id
  join public.unidades u on u.id = m.unidade_id
  where m.organizacao_id = p_organizacao_id
    and m.unidade_id in (select * from eclesia.unidades_do_relatorio_de_membros(p_organizacao_id, 1::smallint))
    and (mf.data_inicio is null or mf.data_inicio <= eclesia.hoje())
    and (mf.data_fim is null or mf.data_fim > eclesia.hoje())
  group by u.id, u.nome, f.nome
  order by u.nome, f.nome;
$$;

-- -----------------------------------------------------------------------------
-- Listas com nomes (só unidades em que o usuário edita membros)
-- -----------------------------------------------------------------------------
-- p_lista: 'aniversariantes' (membros ativos que fazem aniversário no mês
-- p_mes; só dia e mês), 'entradas' (membro desde no período) ou 'saidas'
-- (inativação ou transferência para outra igreja no período; sem o motivo).
create function public.relatorio_membros_lista(p_organizacao_id uuid, p_lista text, p_inicio date, p_fim date, p_mes integer)
returns table (unidade text, nome text, data text, detalhe text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_lista = 'aniversariantes' then
    if p_mes is null or p_mes not between 1 and 12 then
      raise exception 'Mês inválido.' using errcode = '22023';
    end if;
    return query
    select u.nome, m.nome, to_char(d.data_nascimento, 'DD/MM'), null::text
    from public.membros m
    join public.membros_dados_pessoais d on d.membro_id = m.id
    join public.unidades u on u.id = m.unidade_id
    where m.organizacao_id = p_organizacao_id
      and m.situacao = 'ativo'
      and m.unidade_id in (select * from eclesia.unidades_do_relatorio_de_membros(p_organizacao_id, 2::smallint))
      and extract(month from d.data_nascimento) = p_mes
    order by extract(day from d.data_nascimento), m.nome;
  elsif p_lista = 'entradas' then
    perform eclesia.validar_periodo(p_inicio, p_fim);
    return query
    select u.nome, m.nome, to_char(m.membro_desde, 'DD/MM/YYYY'), null::text
    from public.membros m
    join public.unidades u on u.id = m.unidade_id
    where m.organizacao_id = p_organizacao_id
      and m.unidade_id in (select * from eclesia.unidades_do_relatorio_de_membros(p_organizacao_id, 2::smallint))
      and m.membro_desde between p_inicio and p_fim
    order by m.membro_desde, m.nome;
  elsif p_lista = 'saidas' then
    perform eclesia.validar_periodo(p_inicio, p_fim);
    return query
    select u.nome, m.nome, to_char(s.criado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
           case s.situacao_nova when 'transferido' then 'Transferido para outra igreja' else 'Inativado' end
    from public.membros_situacoes s
    join public.membros m on m.id = s.membro_id
    join public.unidades u on u.id = m.unidade_id
    where m.organizacao_id = p_organizacao_id
      and m.unidade_id in (select * from eclesia.unidades_do_relatorio_de_membros(p_organizacao_id, 2::smallint))
      and s.situacao_nova in ('inativo', 'transferido')
      and (s.criado_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
    order by s.criado_em, m.nome;
  else
    raise exception 'Lista inválida.' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Execução das funções
-- -----------------------------------------------------------------------------
revoke all on function
  eclesia.unidades_do_relatorio_de_membros(uuid, smallint),
  eclesia.validar_periodo(date, date)
from public;

revoke all on function
  public.relatorio_membros_resumo(uuid, date, date),
  public.relatorio_membros_funcoes(uuid),
  public.relatorio_membros_lista(uuid, text, date, date, integer)
from public, anon;
grant execute on function
  public.relatorio_membros_resumo(uuid, date, date),
  public.relatorio_membros_funcoes(uuid),
  public.relatorio_membros_lista(uuid, text, date, date, integer)
to authenticated;
