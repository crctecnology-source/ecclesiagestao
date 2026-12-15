# Changelog — Eclésia Gestão

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.1.0] — 14/12/2026 — Fase 1: Fundação

### Adicionado

- Projeto Next.js 16 (App Router) com TypeScript, Tailwind CSS 4 e identidade visual (azul `#153B60`, verde `#16A36A`).
- Integração com o Supabase Auth: entrar, criar conta com confirmação por e-mail, sair, recuperar e redefinir senha.
- Proxy que renova a sessão e protege as áreas privadas.
- Migrations SQL: base, estrutura organizacional, usuários e permissões, segurança/RLS, auditoria e funções da API.
- Estrutura multi-tenant: organizações, denominações, CNPJs (numérico e alfanumérico), igrejas e unidades (sede, filial, congregação, ponto de pregação).
- Seis papéis de organização, além do administrador da plataforma, com matriz de permissões por módulo, acesso por igreja ou por unidade e ajustes individuais.
- Convites de uso único, com validade e presos ao e-mail.
- Auditoria automática e imutável.
- Painel administrativo responsivo (menu lateral no computador, menu deslizante no celular): início, organização e denominações, igrejas, unidades, CNPJs, usuários e acessos, auditoria e minha conta.
- Área do administrador da plataforma: organizações, criação com convite, suspensão e reativação.
- 66 testes automatizados (Vitest + PGlite): conformidade de segurança, isolamento entre organizações e unidades, perfis, convites, integridade, auditoria, CNPJ e validações.
- Documentação: README, Documento Mestre, Arquitetura, Banco de Dados, Segurança, Progresso e Changelog.
