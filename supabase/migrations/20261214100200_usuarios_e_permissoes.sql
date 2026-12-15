-- =============================================================================
-- Eclésia Gestão — Fase 1 — Migration 3/6: usuários, papéis e permissões
--
-- Modelo:
--   papeis                  → 6 papéis das organizações (o administrador da
--                             plataforma fica à parte, em administradores_plataforma)
--   modulos                 → módulos do sistema (catálogo)
--   papel_permissoes        → nível padrão de cada papel em cada módulo
--   organizacao_usuarios    → vínculo do usuário com a organização (papel padrão)
--   acessos_usuario         → a quais igrejas (todas as unidades dela) ou
--                             unidades o vínculo dá acesso, com papel opcional
--                             diferente do padrão naquela igreja/unidade
--   permissoes_individuais  → ajuste do nível por módulo (e opcionalmente por
--                             unidade) para um usuário específico
--   convites                → entrada de novos usuários (token de uso único)
--
-- Níveis: 0 = sem acesso, 1 = consulta, 2 = edição, 3 = administração.
-- =============================================================================

create table public.modulos (
  codigo text primary key check (codigo ~ '^[a-z_]+$'),
  nome text not null,
  ordem int not null
);

insert into public.modulos (codigo, nome, ordem) values
  ('organizacional', 'Estrutura organizacional', 10),
  ('usuarios', 'Usuários e permissões', 20),
  ('financeiro', 'Financeiro', 30),
  ('documentos', 'Documentos e licenças', 40),
  ('membros', 'Membros', 50),
  ('secretaria', 'Secretaria digital', 60),
  ('batismo', 'Batismo', 70),
  ('transferencias', 'Transferência de membros', 80),
  ('notificacoes', 'Notificações', 90),
  ('relatorios', 'Relatórios', 100),
  ('auditoria', 'Auditoria', 110);

create table public.papeis (
  codigo text primary key check (codigo ~ '^[a-z_]+$'),
  nome text not null,
  descricao text not null,
  -- Quanto MENOR, mais poder. Ninguém concede papel de hierarquia menor ou igual à sua.
  hierarquia int not null check (hierarquia > 0)
);

insert into public.papeis (codigo, nome, descricao, hierarquia) values
  ('admin_organizacao', 'Administrador da organização', 'Acesso total à organização: estrutura, usuários e todos os módulos.', 10),
  ('admin_igreja', 'Administrador da igreja', 'Administra a igreja e todas as suas unidades.', 20),
  ('responsavel_filial', 'Responsável pela filial', 'Responde pela operação de uma unidade (filial ou congregação).', 30),
  ('financeiro', 'Financeiro', 'Livro caixa, receitas, despesas e relatórios financeiros.', 40),
  ('secretaria', 'Secretaria', 'Membros, secretaria digital, batismo e transferências.', 40),
  ('consulta', 'Consulta', 'Somente leitura.', 50);

create table public.papel_permissoes (
  papel text not null references public.papeis (codigo),
  modulo text not null references public.modulos (codigo),
  nivel smallint not null check (nivel between 0 and 3),
  primary key (papel, modulo)
);

-- Matriz padrão (docs/SEGURANCA.md). admin_organizacao tem 3 em tudo por regra,
-- mas a linha fica registrada para consulta.
insert into public.papel_permissoes (papel, modulo, nivel)
select p.papel, m.codigo, coalesce((p.niveis ->> m.codigo)::smallint, 0)
from public.modulos m
cross join (values
  ('admin_organizacao', '{"organizacional":3,"usuarios":3,"financeiro":3,"documentos":3,"membros":3,"secretaria":3,"batismo":3,"transferencias":3,"notificacoes":3,"relatorios":3,"auditoria":3}'::jsonb),
  ('admin_igreja',      '{"organizacional":2,"usuarios":3,"financeiro":3,"documentos":3,"membros":3,"secretaria":3,"batismo":3,"transferencias":3,"notificacoes":3,"relatorios":3,"auditoria":1}'::jsonb),
  ('responsavel_filial','{"organizacional":1,"usuarios":1,"financeiro":2,"documentos":2,"membros":2,"secretaria":2,"batismo":2,"transferencias":1,"notificacoes":1,"relatorios":1}'::jsonb),
  ('financeiro',        '{"organizacional":1,"financeiro":2,"documentos":1,"relatorios":1}'::jsonb),
  ('secretaria',        '{"organizacional":1,"documentos":2,"membros":2,"secretaria":2,"batismo":2,"transferencias":2,"notificacoes":2,"relatorios":1}'::jsonb),
  ('consulta',          '{"organizacional":1,"financeiro":1,"documentos":1,"membros":1,"secretaria":1,"batismo":1,"transferencias":1,"relatorios":1}'::jsonb)
) as p (papel, niveis);

-- -----------------------------------------------------------------------------
-- Vínculo usuário ↔ organização
-- -----------------------------------------------------------------------------
create table public.organizacao_usuarios (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  usuario_id uuid not null references public.perfis (id),
  papel text not null references public.papeis (codigo),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'suspenso')),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (organizacao_id, usuario_id),
  unique (id, organizacao_id)
);
create index organizacao_usuarios_usuario_idx on public.organizacao_usuarios (usuario_id);

-- -----------------------------------------------------------------------------
-- Acesso a igrejas (todas as unidades da igreja) ou a unidades específicas
-- -----------------------------------------------------------------------------
create table public.acessos_usuario (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null,
  vinculo_id uuid not null,
  igreja_id uuid,
  unidade_id uuid,
  -- null = usa o papel padrão do vínculo
  papel text references public.papeis (codigo) check (papel is distinct from 'admin_organizacao'),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  check (num_nonnulls(igreja_id, unidade_id) = 1),
  foreign key (vinculo_id, organizacao_id) references public.organizacao_usuarios (id, organizacao_id),
  foreign key (igreja_id, organizacao_id) references public.igrejas (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create unique index acessos_usuario_igreja_unico on public.acessos_usuario (vinculo_id, igreja_id) where igreja_id is not null;
create unique index acessos_usuario_unidade_unico on public.acessos_usuario (vinculo_id, unidade_id) where unidade_id is not null;
create index acessos_usuario_igreja_idx on public.acessos_usuario (igreja_id);
create index acessos_usuario_unidade_idx on public.acessos_usuario (unidade_id);
create index acessos_usuario_organizacao_idx on public.acessos_usuario (organizacao_id);

-- -----------------------------------------------------------------------------
-- Ajustes individuais de permissão
-- -----------------------------------------------------------------------------
create table public.permissoes_individuais (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null,
  vinculo_id uuid not null,
  modulo text not null references public.modulos (codigo),
  -- null = vale para todas as unidades a que o usuário tem acesso
  unidade_id uuid,
  nivel smallint not null check (nivel between 0 and 3),
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  foreign key (vinculo_id, organizacao_id) references public.organizacao_usuarios (id, organizacao_id),
  foreign key (unidade_id, organizacao_id) references public.unidades (id, organizacao_id)
);
create unique index permissoes_individuais_unico
  on public.permissoes_individuais (vinculo_id, modulo, unidade_id) nulls not distinct;
create index permissoes_individuais_organizacao_idx on public.permissoes_individuais (organizacao_id);

-- -----------------------------------------------------------------------------
-- Convites (o token nunca é guardado; só o hash SHA-256)
-- -----------------------------------------------------------------------------
create table public.convites (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null references public.organizacoes (id),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel text not null references public.papeis (codigo),
  igrejas uuid[] not null default '{}',
  unidades uuid[] not null default '{}',
  token_hash text not null unique,
  expira_em timestamptz not null,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aceito', 'cancelado')),
  aceito_por uuid references public.perfis (id),
  aceito_em timestamptz,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
create unique index convites_um_pendente_por_email on public.convites (organizacao_id, email) where situacao = 'pendente';

-- Carimbos e travas
create trigger organizacao_usuarios_carimbo before insert or update on public.organizacao_usuarios
  for each row execute function eclesia.carimbar_registro();
create trigger organizacao_usuarios_trava_organizacao before update on public.organizacao_usuarios
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger organizacao_usuarios_sem_exclusao before delete on public.organizacao_usuarios
  for each row execute function eclesia.impedir_exclusao();

create trigger acessos_usuario_carimbo before insert or update on public.acessos_usuario
  for each row execute function eclesia.carimbar_registro();
create trigger acessos_usuario_trava_organizacao before update on public.acessos_usuario
  for each row execute function eclesia.impedir_troca_de_organizacao();

create trigger permissoes_individuais_carimbo before insert or update on public.permissoes_individuais
  for each row execute function eclesia.carimbar_registro();
create trigger permissoes_individuais_trava_organizacao before update on public.permissoes_individuais
  for each row execute function eclesia.impedir_troca_de_organizacao();

create trigger convites_carimbo before insert or update on public.convites
  for each row execute function eclesia.carimbar_registro();
create trigger convites_trava_organizacao before update on public.convites
  for each row execute function eclesia.impedir_troca_de_organizacao();
create trigger convites_sem_exclusao before delete on public.convites
  for each row execute function eclesia.impedir_exclusao();
