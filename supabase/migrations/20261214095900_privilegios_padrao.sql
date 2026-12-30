-- =============================================================================
-- Eclésia Gestão — Migration 0: privilégios padrão fechados
--
-- Conforme a configuração do projeto, o Supabase libera sozinho toda tabela,
-- sequência e função nova do schema public para anon e authenticated. O projeto
-- de testes nasceu fechado; o de produção (30/12/2026) nasceu aberto.
--
-- As demais migrations contam com o padrão fechado: cada uma concede só o
-- necessário, muitas vezes por coluna. Por isso esta roda antes de todas.
-- Não altera tabelas nem funções que já existem.
-- =============================================================================

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
