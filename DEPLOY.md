# Roteiro de publicação — Eclésia Gestão

Decisões do Carlos (18/12/2026):

- Hospedagem: **Vercel**.
- Código: repositório **privado no GitHub**, criado pelo Carlos.
- Endereço: o da Vercel no início; domínio próprio depois. **Não** é `ecclesia-gestao.vercel.app`: esse endereço é de outro sistema, de terceiros ("Ecclesia Gestão — Gestão Paroquial", conferido em 30/12/2026). O nosso é `https://ecclesiagestao.vercel.app` (projeto criado pelo Carlos). Erro 500 em todas as páginas indica variável do Supabase ausente ou inválida: corrigir na Vercel e fazer Redeploy.
- Banco: **projeto novo no Supabase** só para produção. O projeto atual (`ecclesia-gestao`, ref `dkxkzmdyptmtdrzelfhx`) continua como ambiente de testes.

Nenhum passo abaixo foi executado. Cada um que altera algo fora do computador (enviar o código, criar ou alterar o banco de produção, publicar) depende de autorização do Carlos.

## 1. Repositório no GitHub

1. Carlos cria o repositório **privado** no GitHub, vazio (sem README, sem .gitignore), e envia o endereço.
2. Com autorização, ligamos e enviamos o código:
   ```powershell
   git -C C:\Projetos\ecclesia-gestao remote add origin https://github.com/USUARIO/REPOSITORIO.git
   git -C C:\Projetos\ecclesia-gestao push -u origin master
   ```
3. O que **não** vai para o repositório (conferido em 18/12/2026 com `git check-ignore`): `.env.local`, `tests/manual/*.local.md` (senhas das contas de teste), `supabase/.temp`, `*.tsbuildinfo`. Nenhuma chave secreta aparece no código.

## 2. Supabase de produção

1. Carlos cria o projeto no painel do Supabase. Região sugerida: **South America (São Paulo)**, a mesma do projeto de testes. A senha do banco fica só com o Carlos (gerenciador de senhas); ela não é usada pela aplicação.
2. Com autorização, aplicamos as migrations no projeto novo. O CLI pede a senha do banco no próprio terminal, digitada pelo Carlos:
   ```powershell
   npx supabase db push --remote=wzbqqtziginztikxzqjg --dry-run
   npx supabase db push --remote=wzbqqtziginztikxzqjg
   ```
   A pasta continua ligada ao projeto de **testes**: a produção só é usada quando o ref aparece no comando.
3. **Authentication → URL Configuration** do projeto de produção:
   - Site URL: `https://ecclesiagestao.vercel.app`
   - Redirect URLs: `https://ecclesiagestao.vercel.app/auth/callback**`
4. **Authentication → Providers → Email:** manter a confirmação de e-mail ligada.
5. **Modelos de e-mail:** colar `supabase/templates/confirmacao.html` e `supabase/templates/recuperacao.html` (veja o README).
6. **E-mail (SMTP):** o envio embutido do Supabase manda poucos e-mails por hora, o que só serve para os primeiros testes. Antes de abrir para as igrejas, configurar um SMTP próprio (ex.: Resend), com domínio verificado. A chave fica só no painel do Supabase.
7. **Storage:** os buckets `documentos` e `comprovantes` são criados pelas migrations, privados e com tamanho e tipos limitados. Não é preciso criar nada à mão.
8. **Primeiro administrador da plataforma:** criar a conta pelo site já publicado e rodar o SQL do README no SQL Editor do projeto de produção.

## 3. Vercel

1. Em vercel.com, **Add New → Project**, importar o repositório do GitHub. Framework: Next.js (detectado). Os comandos padrão servem (`npm install`, `npm run build`).
2. **Environment Variables** (Production), copiadas do painel do Supabase **de produção** (Project Settings → API):

   | Variável | Valor |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://REF.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | a chave **publishable** (`sb_publishable_...`) |
   | `SITE_URL` | `https://ecclesiagestao.vercel.app` (sem barra no final) |

   **Nunca** cadastrar a chave secreta (`sb_secret_...` / `service_role`). A aplicação recusa essa chave ao iniciar (`lib/env.ts`), e nenhum recurso dela precisa da chave.
3. Em **Settings → Functions**, escolher a região **São Paulo (gru1)**, perto do banco.
4. Publicar. Depois, conferir o endereço final e, se ele mudar, ajustar `SITE_URL` e as URLs do passo 2.3.
5. Previews (branches) usam as mesmas variáveis só se forem cadastradas para "Preview". Recomendação: **não** apontar previews para o banco de produção.

## 4. Ajustes já feitos no código para a Vercel

- **Arquivos direto para o Storage** (migration `20261224100000_envio_direto_arquivos.sql`). A Vercel aceita no máximo 4,5 MB por requisição, e documentos chegam a 10 MB. Agora o servidor registra o arquivo como "pendente" e devolve um link de envio assinado (criado com a sessão do usuário). O navegador envia o arquivo direto ao Storage, e o servidor confere tamanho e conteúdo antes de ativar. O banco só ativa se o objeto existe com o mesmo tamanho e tipo, e o Storage só aceita envio para registro pendente. Arquivo pendente não aparece nem abre. Se o envio não terminar (janela fechada no meio), o registro fica pendente e invisível.
- O limite de corpo das Server Actions voltou para 1 MB (`next.config.ts`).
- Cabeçalhos de segurança, CSP e HSTS já estão no `next.config.ts`. HSTS só vale em produção.
- `--use-system-ca` aparece só nos scripts locais (`package.json`), por causa do antivírus desta máquina. A Vercel não usa esses scripts para rodar o site.

## 5. Conferência depois de publicar

1. Abrir o site, criar a conta do administrador da plataforma e confirmar o e-mail.
2. Criar a primeira organização e aceitar o convite do administrador dela.
3. Cadastrar uma igreja e uma unidade, um membro, um documento com arquivo PDF de mais de 4,5 MB e um comprovante.
4. Abrir o arquivo e o comprovante; conferir que, sem sessão, o endereço do arquivo responde 404.
5. Conferir os cabeçalhos (`curl -I https://ecclesiagestao.vercel.app`): CSP, HSTS e X-Frame-Options.

## Pendências antes de abrir para as igrejas

- Nome: já existe um sistema de terceiros quase com o mesmo nome. Pesquisar a marca no INPI e o domínio antes de divulgar.
- SMTP próprio (passo 2.6).
- Revisão jurídica dos textos de consentimento (LGPD) e da política de privacidade.
- Domínio próprio: ao trocar, atualizar `SITE_URL` e as URLs do Supabase.
- Backups: o plano gratuito do Supabase não tem backup diário com restauração; avaliar o plano Pro antes de guardar dados reais.
