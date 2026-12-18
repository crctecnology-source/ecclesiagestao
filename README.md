# Eclésia Gestão

**Gestão inteligente a serviço da igreja.**

Plataforma SaaS para administração de denominações, igrejas, congregações e organizações religiosas, com isolamento completo de dados entre organizações (multi-tenant).

Fase atual: **Fase 1 — Fundação** (estrutura organizacional, usuários, permissões, autenticação, RLS e auditoria). Veja [PROGRESSO_DO_PROJETO.md](PROGRESSO_DO_PROJETO.md).

## Tecnologias

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage) · Vitest + PGlite · Vercel.

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [DOCUMENTO_MESTRE.md](DOCUMENTO_MESTRE.md) | Objetivo, regras de negócio e decisões aprovadas |
| [ARQUITETURA.md](ARQUITETURA.md) | Organização do código, fluxo de autenticação e de autorização |
| [BANCO_DE_DADOS.md](BANCO_DE_DADOS.md) | Tabelas, relacionamentos, migrations e funções |
| [SEGURANCA.md](SEGURANCA.md) | RLS, perfis de acesso, matriz de permissões, LGPD |
| [PROGRESSO_DO_PROJETO.md](PROGRESSO_DO_PROJETO.md) | Concluído, pendente, erros encontrados, próximos passos |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de versões |
| [DEPLOY.md](DEPLOY.md) | Roteiro de publicação (GitHub, Supabase de produção, Vercel) |

## Instalação

Pré-requisitos: Node.js 20 ou superior (testado com Node 26) e um projeto no [Supabase](https://supabase.com).

```bash
npm install
cp .env.example .env.local   # no Windows: copy .env.example .env.local
```

Preencha `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`: em Supabase → Project Settings → API.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: a chave **pública** (publishable ou anon). A aplicação recusa a chave secreta.
- `SITE_URL`: endereço público do site, usado nos links de e-mail e convite. Pode ficar vazio em desenvolvimento.

### Banco de dados

As migrations ficam em `supabase/migrations/` e devem ser aplicadas **em ordem**. Há duas opções:

1. **Supabase CLI** (recomendado):
   ```bash
   npx supabase login
   npx supabase link --project-ref SEU_PROJETO
   npx supabase db push
   ```
2. **SQL Editor** do painel do Supabase: execute cada arquivo, do mais antigo para o mais novo.

### Configuração do Supabase Auth

- Authentication → URL Configuration:
  - **Site URL**: o endereço do site.
  - **Redirect URLs**: adicione `http://localhost:3000/auth/callback**` e `https://SEU-DOMINIO/auth/callback**` (o `**` aceita o `?proximo=...` que o sistema acrescenta).
- Mantenha a **confirmação de e-mail ligada** (Authentication → Providers → Email → Confirm email). O aceite de convite compara o e-mail do convite com o da conta.
- **E-mail próprio (SMTP):** o serviço embutido do Supabase envia só alguns e-mails por hora. Configure um SMTP (por exemplo, Resend: host `smtp.resend.com`, porta `465`, usuário `resend`, senha = chave de API) em Authentication → Emails → SMTP Settings. A chave fica só no painel do Supabase.
- **Modelos de e-mail em português:** cole o conteúdo de `supabase/templates/confirmacao.html` em "Confirm signup" e de `supabase/templates/recuperacao.html` em "Reset password" (Authentication → Emails → Templates). O assunto sugerido está no comentário no topo de cada arquivo.

### Primeiro administrador da plataforma

1. Crie sua conta em `/cadastro` e confirme o e-mail.
2. No SQL Editor, rode (troque pelo seu e-mail):
   ```sql
   insert into public.administradores_plataforma (usuario_id)
   select id from public.perfis where email = 'seu-email@exemplo.com';
   ```
3. Entre no sistema e abra `/plataforma`. Ali você cria a primeira organização e gera o convite do administrador dela.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento (http://localhost:3000) |
| `npm run build` | Compilação de produção |
| `npm run start` | Roda a compilação de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | Verificação de tipos (TypeScript) |
| `npm test` | Testes (regras da aplicação, migrations e RLS num PostgreSQL em memória) |

`dev` e `start` rodam o Node com `--use-system-ca`, para ele aceitar os certificados instalados no Windows. Sem isso, antivírus que inspecionam HTTPS (por exemplo, o Web/Mail Shield do Avast) fazem toda chamada ao Supabase falhar com `fetch failed` / `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, e o login e o cadastro mostram "Não foi possível concluir agora".

Os testes de banco usam o [PGlite](https://pglite.dev) (PostgreSQL em memória) com uma simulação mínima do Supabase. **Não acessam nenhum banco real.**

## Publicação (Vercel)

1. Importe o repositório na Vercel.
2. Cadastre as mesmas variáveis do `.env.local` em Project Settings → Environment Variables.
3. Aplique as migrations no Supabase de produção **antes** de publicar a versão que depende delas.

Nunca coloque a chave `service_role`/`sb_secret_` no código, no repositório nem em variável `NEXT_PUBLIC_`.
