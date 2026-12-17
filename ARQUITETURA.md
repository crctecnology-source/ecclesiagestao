# Arquitetura — Eclésia Gestão

## Visão geral

```
Navegador ──► Vercel (Next.js 16, App Router)
                │  proxy.ts            renova a sessão e redireciona sem login
                │  Server Components   leem dados com a sessão do usuário
                │  Server Actions      validam (Zod) e gravam com a sessão do usuário
                ▼
             Supabase
                ├─ Auth      login, cadastro, recuperação de senha (cookies via @supabase/ssr)
                ├─ PostgreSQL  RLS em todas as tabelas + funções de segurança
                └─ Storage   (a partir da fase de documentos)
```

Não existe cliente Supabase com chave secreta. **Toda** leitura e gravação usa a chave pública mais a sessão do usuário, então a RLS sempre se aplica.

## Diretórios

```
app/
  (acesso)/            entrar, cadastro, recuperar e redefinir senha, convite, sem-acesso
  (painel)/painel/     painel da organização (menu lateral)
  (plataforma)/plataforma/  área do administrador da plataforma
  (publico)/formulario/[codigo]  formulário público da secretaria digital (sem login)
  auth/callback/       destino dos links de e-mail do Supabase
  globals.css          tokens visuais (cores e sombras)
components/
  layout/              logo, ícones, PainelShell (menu lateral e menu do celular)
  ui/                  Formulario/Campo/Selecao/Caixas, tabela, cartões, selos
  formularios/         campos compartilhados (endereço)
  links/               telas de links públicos (secretaria e batismo)
config/
  site.ts              nome, slogan e descrição
  navegacao.ts         itens do menu e nível mínimo de cada um
features/<área>/
  schemas.ts           validação (Zod), usada no servidor
  consultas.ts         leituras (server-only)
  actions.ts           Server Actions
lib/
  supabase/            clientes do navegador, do servidor e do proxy
  sessao.ts            ÚNICO ponto de usuário, organização ativa e permissões
  permissoes.ts        papéis, módulos e níveis (rótulos e checagens)
  arquivos.ts          conferência de arquivos enviados (assinatura e nome)
  cnpj.ts, rotas.ts, formularios.ts, erros-banco.ts, env.ts, origem.ts
supabase/migrations/   migrations SQL versionadas (AAAAMMDDHHMMSS_nome.sql)
tests/
  db/                  banco PGlite com simulação do Supabase e cenário de exemplo
  unit/                testes (Vitest)
```

## Autenticação

1. **Entrar**: `signInWithPassword` numa Server Action. A sessão fica em cookies httpOnly (`@supabase/ssr`).
2. **Criar conta**: `signUp` com confirmação por e-mail. O link volta para `/auth/callback`, que troca o código pela sessão e redireciona ao destino (`?proximo=`, só caminhos internos).
3. **Recuperar senha**: `resetPasswordForEmail` → `/auth/callback?proximo=/redefinir-senha` → `updateUser`.
4. **Proxy** (`proxy.ts`, o antigo middleware): renova o token a cada requisição e manda quem não está logado para `/entrar`. É só uma conveniência: quem decide o acesso é o servidor e o banco.
5. `getClaims()` valida a assinatura do token em toda leitura da sessão (diferente de `getSession`).

## Autorização (em camadas)

1. **Menu** (`config/navegacao.ts`): esconde o que o usuário não pode usar.
2. **Página** (`exigirPermissao`, `exigirAdminOrganizacao`, `exigirAdminPlataforma`): sem permissão, responde 404.
3. **Server Action**: confere a permissão de novo e pega a organização **da sessão**, nunca do formulário.
4. **Banco (RLS e funções)**: a regra final. Mesmo uma chamada direta à API do Supabase com o token do usuário só alcança o que as políticas permitem.

As permissões que aparecem na tela vêm de `minhas_permissoes` (maior nível por módulo entre as unidades acessíveis). A decisão real é por linha, na RLS.

## Organização ativa

O usuário pode participar de várias organizações. A escolhida fica no cookie `eclesia_organizacao`, que só guarda a preferência: o servidor só aceita uma organização em que o usuário tem vínculo ativo, e todas as consultas filtram por ela.

## Cache Components

`cacheComponents` está ligado. Tudo que lê a sessão chama `connection()` (em `createSupabaseServerClient`) e fica dentro de `<Suspense>` (layouts do painel e da plataforma). Não usar `new Date()` sem argumento em componentes de servidor fora de `Suspense`/`"use cache"`.

## Dinheiro e datas

- `lib/dinheiro.ts`: valores em centavos inteiros. Leitura do que o usuário digita ("1.234,56"), conversão de e para o texto do banco e formatação em reais. Nunca `parseFloat`.
- `lib/datas.ts`: datas de calendário como texto "AAAA-MM-DD" no fuso de Brasília. `hoje()` só é chamado depois do acesso à sessão, em telas com `loading.tsx`.

## Formulários

`components/ui/formulario.tsx` liga um `<form>` a uma Server Action com `useActionState`. Ele mostra a mensagem geral e o erro de cada campo, e preserva o que foi digitado quando há erro. Cada action devolve um `EstadoFormulario` e redireciona quando dá certo.
