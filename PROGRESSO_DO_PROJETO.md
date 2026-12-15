# Progresso do projeto — Eclésia Gestão

Atualizado em 14/12/2026.

## Fase 1 — Fundação

**Situação:** código, migrations e testes automatizados concluídos; migrations aplicadas no Supabase (projeto `ecclesia-gestao`). **Falta validar login e telas com usuários reais** (ver "Pendente").

### Concluído

| Entrega | Onde | Verificação |
| --- | --- | --- |
| Estrutura Next.js 16 + TypeScript + Tailwind 4 | raiz, `app/` | build de produção ok |
| Integração Supabase (navegador, servidor, proxy) | `lib/supabase/`, `proxy.ts` | build ok; redirecionamento sem login conferido com servidor local |
| Organização dos diretórios | ver ARQUITETURA.md | — |
| Estrutura PostgreSQL e 6 migrations incrementais | `supabase/migrations/` | aplicadas do zero no PGlite a cada execução dos testes |
| Organizações, denominações, igrejas, unidades, CNPJs e relacionamentos | migration 2 + telas em `/painel` | testes de integridade |
| Perfis, vínculos, papéis, permissões, acesso às unidades | migration 3 | testes de permissões e hierarquia |
| Políticas RLS e funções de segurança | migration 4 | testes de conformidade e isolamento |
| Auditoria imutável | migration 5, `/painel/auditoria` | testes de auditoria |
| Autenticação: entrar, criar conta, sair | `/entrar`, `/cadastro` | páginas renderizadas localmente; **login não testado em Supabase real** |
| Recuperação de senha | `/recuperar-senha`, `/redefinir-senha`, `/auth/callback` | **não testado em Supabase real** |
| Convites (entrada na organização) | `/painel/usuarios`, `/convite/[token]` | fluxo testado no banco |
| Painel administrativo inicial (menu lateral + celular) | `app/(painel)` | build ok; telas internas não navegadas com dados reais |
| Área do administrador da plataforma | `/plataforma` | regras testadas no banco |
| Testes de isolamento entre organizações e unidades | `tests/unit/isolamento-db.test.ts` | 43 testes passando |
| Documentação técnica | README e os 6 documentos | — |

Resultado atual: `npm test` com 66 testes passando, `npm run lint` sem problemas, `npm run typecheck` sem erros e `npm run build` concluído.

### Critérios de aceite da Fase 1

- [x] Migrations aplicam do zero, em ordem, sem erro.
- [x] Toda tabela com RLS; `anon` sem acesso; funções com `search_path` fixo.
- [x] Usuário de uma organização não lê nem altera dados de outra (testado por tabela).
- [x] Usuário de uma unidade não vê unidades sem acesso (responsável, financeiro, consulta).
- [x] Administrador da igreja limitado à própria igreja; sem escalada de papel.
- [x] Administrador da plataforma sem acesso a dados internos.
- [x] Convite: e-mail certo, uso único, validade.
- [x] Nenhum registro muda de organização nem é excluído; auditoria imutável.
- [x] Compilação de produção sem erros.
- [x] Migrations aplicadas no Supabase do projeto (14/12/2026, `supabase db push`; conformidade de RLS conferida no banco real).
- [ ] Login, cadastro, confirmação de e-mail e recuperação de senha testados no Supabase real.
- [ ] Navegação manual do painel com cada perfil (admin da organização, admin da igreja, responsável, financeiro, secretaria, consulta) em computador e celular.

### Pendente (para fechar a Fase 1)

1. Criar o projeto Supabase de desenvolvimento e preencher o `.env.local` (precisa das credenciais do responsável).
2. ~~Aplicar as migrations~~ (feito em 14/12/2026). Configurar URLs de redirecionamento e confirmação de e-mail (README).
3. Cadastrar o primeiro administrador da plataforma e testar o roteiro manual: criar organização → aceitar convite → cadastrar estrutura → convidar um usuário de cada perfil → conferir o que cada um vê.
4. Criar o repositório no GitHub e o projeto na Vercel (precisa de autorização).

### Erros encontrados e corrigidos

| Erro | Causa | Correção |
| --- | --- | --- |
| `INSERT … RETURNING` recusado pela RLS em CNPJs, igrejas e unidades | A política de leitura procurava o `id` numa função que consultava a própria tabela, e a linha recém-inserida ainda não aparece nessa consulta | As políticas passaram a receber os dados da própria linha (`acessa_unidade(organizacao_id, igreja_id, id)`) |
| Esquema de edição de unidade não compilava | `safeExtend` do Zod 4 não aceita trocar o tipo de um campo | Esquema base sem refinamento, estendido antes do `refine` |
| Lint: `setState` dentro de `useEffect` no menu do celular | Fechar o menu ao navegar com efeito | O estado guarda em qual página o menu foi aberto e fecha sozinho ao mudar de página |
| Símbolo da marca sumia no cabeçalho azul | Mesma cor do fundo | Contorno no símbolo quando o fundo é escuro |

### Próximos passos (depois de fechar a Fase 1)

- **Fase 2 (proposta):** módulo financeiro, com livro caixa por CNPJ, contas, categorias, receitas e despesas, comprovantes no Storage, fechamentos e relatório consolidado.
- Testes de tela (Playwright) com um projeto Supabase de testes.
- Termos de uso, política de privacidade e consentimento (LGPD).
- Envio de convites por e-mail (hoje o link é copiado e enviado pelo administrador).
