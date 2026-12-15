# Documento Mestre — Eclésia Gestão

Referência principal do projeto, a partir das **Instruções Oficiais de Desenvolvimento v1.0**. Mudanças de arquitetura, tecnologias, regras de negócio, hierarquia de permissões, estrutura multi-tenant ou regras de privacidade **exigem justificativa e autorização** antes de entrar no código.

## 1. Objetivo

Plataforma SaaS responsiva (computador, tablet e celular) para administrar:

- denominações, igrejas, congregações, matrizes e filiais, com vários CNPJs;
- usuários e permissões;
- livro caixa, receitas e despesas;
- documentos, licenças e controle de validade;
- membros, familiares, funções ministeriais e transferências;
- secretaria digital: cadastro público de novos membros e inscrições para batismo, com aprovação;
- notificações automáticas, relatórios administrativos e financeiros, auditoria.

## 2. Tecnologias aprovadas

Next.js (App Router), TypeScript, Tailwind CSS, Supabase PostgreSQL, Supabase Auth, Supabase Storage, Git/GitHub e Vercel.

## 3. Multi-tenant

- Cada **organização** é um cliente da plataforma. Nenhuma organização vê dados de outra.
- Uma organização pode ser: denominação com várias igrejas, igreja independente, organização com vários CNPJs, ou organização com matriz, filiais e congregações.
- **Organização, igreja, unidade e pessoa jurídica são entidades diferentes**, com tabelas e relacionamentos próprios (ver [BANCO_DE_DADOS.md](BANCO_DE_DADOS.md)).
- Um usuário pode acessar uma ou várias unidades, conforme as permissões recebidas.

## 4. Perfis de acesso

1. Administrador da plataforma
2. Administrador da organização
3. Administrador da igreja
4. Responsável pela filial
5. Financeiro
6. Secretaria
7. Consulta

Permissões individuais por módulo e por unidade. A autorização é validada **no servidor e no PostgreSQL (RLS)**, nunca só na tela. O administrador da plataforma **não tem acesso automático** ao conteúdo das organizações.

## 5. Módulos

Organizacional · Financeiro · Documental · Membros · Secretaria digital · Batismo · Transferência de membros · Notificações · Auditoria. O detalhamento está nas Instruções Oficiais; cada módulo entra numa fase própria.

## 6. Regras fundamentais

- Não duplicar pessoas em transferências.
- Solicitações públicas não viram membros automaticamente.
- Inscrições de batismo não são aprovadas automaticamente.
- Arquivos privados nunca são públicos.
- Nenhuma alteração financeira sem autorização.
- Históricos importantes não são excluídos.
- Caixas de CNPJs diferentes não se misturam; relatórios consolidados são permitidos.
- Aprovações e transferências são registradas.
- Proteção contra cadastros duplicados e controle de validade dos links públicos.
- Proteção de dados pessoais conforme a LGPD.

## 7. Identidade visual

- Nome: **ECLÉSIA GESTÃO**. Slogan: *Gestão inteligente a serviço da igreja.*
- Azul institucional `#153B60`, verde `#16A36A`, branco e cinza claro (tokens em `app/globals.css`).
- Menu lateral no computador; navegação adaptada no celular.

## 8. Padrão de desenvolvimento

Trabalho por fases. Cada fase entrega código funcional, banco, migrations, RLS, validações, testes, documentação, instruções de instalação e critérios de aceite. Proibido:

- dados fictícios apresentados como reais (exemplos são identificados como exemplos);
- funcionalidades só visuais, botões sem funcionamento ou permissões simuladas;
- segredos no código-fonte.

Não avançar de fase sem concluir, testar e documentar a atual.

## 9. Decisões técnicas da Fase 1

Decisões internas tomadas dentro da autonomia prevista (seção 14 das Instruções):

| Decisão | Motivo |
| --- | --- |
| A entrada de usuários numa organização é **somente por convite** (token de uso único, 7 dias, preso ao e-mail). O cadastro público só cria a conta de acesso. | Ninguém se vincula sozinho a uma organização, e a chave `service_role` não é usada. |
| O administrador da plataforma cria a organização e gera o convite do primeiro administrador dela. Ele vê só nome, tipo e situação das organizações. | Atende ao requisito de privacidade. |
| O acesso do usuário é dado por **igreja inteira** (todas as unidades, inclusive as futuras) ou por **unidade**, com papel opcional diferente por acesso. | Permite "permissões por módulo e unidade" sem duplicar cadastros. |
| Ajustes individuais por módulo (e opcionalmente por unidade) nunca liberam unidades sem acesso. | Evita escalada de privilégio. |
| Matriz e filial de CNPJ são calculadas pela **raiz** do CNPJ (8 primeiros caracteres; ordem `0001` = matriz). | Não depende de vínculo manual, que poderia ficar inconsistente. |
| Aceita o **CNPJ alfanumérico** da Receita Federal, além do numérico. | O formato novo já está em vigor. |
| Endereço fica em colunas da própria unidade e do CNPJ. | Simples na Fase 1. Uma tabela própria pode ser criada quando membros e documentos precisarem de vários endereços. |
| Registros da estrutura não são excluídos: são inativados. A trava vale também no banco (gatilho). | Atende à regra de não excluir históricos. |
| A auditoria é feita por gatilhos no banco e é imutável. | Não depende da aplicação lembrar de registrar. |
| Testes de banco em PGlite (PostgreSQL em memória). | Testam as migrations e a RLS reais sem tocar em um banco real. |
