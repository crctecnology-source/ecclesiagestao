<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Regras do projeto Eclésia Gestão

- A referência principal é o `DOCUMENTO_MESTRE.md` (Instruções Oficiais). Mudar arquitetura, tecnologias, regras de negócio, hierarquia de permissões, multi-tenant ou privacidade exige justificativa e autorização.
- Interface, textos e comentários em português do Brasil.
- Cores e medidas só pelos tokens de `app/globals.css` (ex.: `bg-brand-800`, `text-ink-muted`); nada de hexadecimal solto nos componentes.
- Menu só em `config/navegacao.ts`; usuário, organização ativa e permissões só de `lib/sessao.ts`.
- Toda tela confere a permissão no servidor (`exigirPermissao`/`exigirAdminOrganizacao`), e o banco aplica a RLS. Nunca usar a chave service_role.
- Toda tabela nova segue o checklist de `SEGURANCA.md` e tem teste de isolamento.
- Migrations novas em `supabase/migrations/`; nunca editar uma migration já aplicada em produção.
- Sem dados fictícios como reais, sem botões sem funcionamento, sem permissões simuladas.
- Dinheiro: `numeric(14,2)` no banco e centavos inteiros na aplicação.
- Com `cacheComponents`, não usar `new Date()`/`Date.now()` direto em componentes de servidor sem `Suspense` ou `"use cache"`.
- Atualizar `PROGRESSO_DO_PROJETO.md` e `CHANGELOG.md` a cada entrega.
- Não alterar banco de produção, publicar ou fazer deploy sem autorização do Carlos.
