# Changelog — Eclésia Gestão

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.10.1] — 30/12/2026 — Privilégios padrão

### Segurança

- Migration que fecha os privilégios padrão do schema public antes de criar as tabelas, para a produção ficar igual ao ambiente de testes.

## [0.10.0] — 18/12/2026 — Preparação para publicação

### Alterado

- Documentos e comprovantes vão do navegador direto ao Storage do Supabase, por link de envio assinado. Assim a Vercel não limita os arquivos a 4,5 MB, e o servidor recebe só texto: o limite das Server Actions caiu de 21 MB para 1 MB.
- Arquivo registrado começa como pendente e só fica ativo depois de conferido (tamanho e conteúdo no servidor; tamanho e tipo do objeto no banco).

### Adicionado

- `DEPLOY.md`: roteiro de publicação (GitHub privado, Supabase novo para produção, Vercel).

## [0.9.0] — 18/12/2026 — Fase 9: Relatório de membros

### Adicionado

- Relatório de membros por unidade: situação atual, entradas, saídas, transferências entre unidades, batismos e funções em exercício, com período escolhido.
- Listas de aniversariantes do mês, entradas e saídas para quem edita membros.
- Impressão e download em CSV de cada parte. Página "Relatórios" e item no menu.

### Segurança

- Cada unidade só entra no relatório com acesso a Relatórios e a Membros nela; listas com nomes só com edição de membros, sem dados de contato, documentos ou endereço.
- O CSV neutraliza células que começam como fórmula e não fica em cache.

## [0.8.0] — 18/12/2026 — Fase 8: Notificações

### Adicionado

- Avisos no painel para pedidos de transferência (pedido e decisão), solicitações de cadastro, inscrições de batismo e documentos vencendo ou vencidos (60, 30 e 15 dias).
- Página "Notificações", item no menu com o número de avisos em aberto e sino no topo do celular.

### Alterado

- Cada formulário passou a gerar ids próprios para os campos (dois formulários na mesma página não repetem ids).

### Segurança

- Cada aviso só aparece para quem edita o módulo de origem naquela unidade ou CNPJ e tem acesso às notificações, conferido pela RLS a cada leitura. Avisos e leituras só são gravados por gatilhos e funções do banco.

## [0.7.0] — 17/12/2026 — Fase 7: Transferências

### Adicionado

- Transferência de membros entre unidades: a origem pede, o destino aceita ou recusa com motivo, e a origem pode cancelar enquanto está pendente.
- Saída para outra igreja, com o membro passando a "transferido" e carta de transferência para imprimir.
- Cartão "Transferências" na ficha do membro, filtro "Transferidos" na lista e item "Transferências" no menu.

### Alterado

- Mudar o membro de igreja continua bloqueado na edição do cadastro; agora só a transferência aceita faz isso.
- Funções em exercício são encerradas na data da transferência.

### Segurança

- A tabela de transferências só aceita gravação pelas funções, que conferem a edição na origem (pedir, cancelar, saída) ou no destino (aceitar, recusar).
- Antes de aceitar, o destino vê só dados básicos, por função; a ficha completa só depois. Auditoria só com os nomes dos campos.

## [0.6.0] — 17/12/2026 — Fase 6: Documentos e licenças

### Adicionado

- Documentos de cada unidade ou CNPJ, com tipo, título e observações; arquivamento com motivo e reativação.
- Versões (renovações) com emissão, validade, número e arquivos; o vencimento é calculado pelo banco e a versão anterior fica no histórico.
- Catálogo de tipos de documento por organização, com validade padrão e tipos sugeridos.
- Lista com filtros (ativos, vencem em 60 dias, vencidos, arquivados) e resumo de vencimentos.
- Item "Documentos" no menu.

### Alterado

- Conferência da assinatura dos arquivos em `lib/arquivos.ts` (financeiro e documentos); `Dados` passou para `components/ui/pagina.tsx`.
- Limite do corpo das Server Actions e do proxy: 21 MB.

### Segurança

- Bucket privado `documentos`: leitura exige consulta no documento; envio exige edição, versão vigente de documento ativo e o arquivo já registrado. Sem alteração nem exclusão no Storage.
- Documento de CNPJ segue o maior nível entre as unidades ligadas ao CNPJ; a unidade ou o CNPJ do documento não mudam.

## [0.5.0] — 16/12/2026 — Fase 5: Batismo

### Adicionado

- Links públicos de inscrição para o batismo (mesmas regras de validade e limite dos links da secretaria).
- Formulário público de inscrição com dados essenciais, responsável legal para menores de 18 anos e aceite LGPD.
- Condução das inscrições: aprovação ou recusa (com motivo), preparação concluída, agendamento em celebração, registro do batismo realizado e desistência.
- Celebrações de batismo por unidade (data, horário, local), com encerramento e cancelamento.
- Ao registrar o batismo: ligar a um membro (a data vai para a ficha), criar o membro ou só registrar, sempre por escolha de quem registra.

### Alterado

- Telas de links públicos compartilhadas entre secretaria e batismo (`components/links/telas.tsx`); o link desativado deixa de mostrar o endereço.

### Segurança

- Uma terceira função pública (`enviar_inscricao_batismo`), que só aceita links de batismo; a lista fechada do teste de conformidade foi atualizada.
- Inscrições de batismo nunca são aprovadas automaticamente; menores exigem responsável.

## [0.4.0] — 16/12/2026 — Fase 4: Secretaria digital

### Adicionado

- Links públicos de cadastro por unidade, com validade (até 1 ano), limite opcional de envios e desativação.
- Formulário público (sem login) com os mesmos dados do cadastro interno, mensagem para a igreja e aceite obrigatório do uso dos dados (LGPD).
- Fila de solicitações (pendentes, aprovadas, recusadas) com alerta de possível duplicado.
- Aprovação que cria o membro na unidade escolhida e recusa com motivo.

### Segurança

- Primeira exceção de acesso público: só duas funções, que exigem o código do link; nenhuma tabela aberta. Lista fechada no teste de conformidade.
- Solicitação nunca vira membro sozinha; CPF já cadastrado não pode ser aprovado; o público não descobre quem já é membro.
- Até 30 envios por hora por link e campo invisível contra robôs.

## [0.3.0] — 16/12/2026 — Fase 3: Membros

### Adicionado

- Cadastro de membros por unidade: dados básicos (nome, unidade, membro desde, situação) e dados pessoais (nascimento, sexo, estado civil, CPF opcional, contato, endereço, batismo, igreja anterior, observações).
- Lista com busca por nome, filtro por unidade e situação, totais de ativos e inativos e funções em exercício.
- Ficha do membro com família, funções ministeriais (atribuir e encerrar) e situação (inativar com motivo, reativar) com histórico.
- Catálogo de funções ministeriais por organização, com um conjunto sugerido.
- Auditoria mínima para dados de membros: só os nomes dos campos alterados, sem valores.

### Segurança

- Consulta vê apenas dados básicos e funções; dados pessoais, família e histórico só para quem edita na unidade (RLS).
- CPF validado na aplicação e no banco, único por organização.
- Retirado o EXECUTE público das funções de gatilho de auditoria.

### Corrigido (validação)

- Datas de nascimento, batismo e "membro desde" anteriores a 2000 eram recusadas.
- Erro de servidor ao abrir a ficha do membro.
- Layout do formulário de familiar e formatação do telefone.

## [0.2.0] — 16/12/2026 — Fase 2: Financeiro

### Adicionado

- Módulo financeiro com livro caixa por CNPJ: cada lançamento é de uma unidade e vai para o CNPJ responsável por ela.
- Contas (caixa, conta corrente, poupança, aplicação) por CNPJ, com saldo inicial e saldo até hoje.
- Categorias de receita e despesa por organização, com um conjunto sugerido para igrejas.
- Lançamentos de receitas e despesas: inclusão, correção e cancelamento com motivo. Nada é excluído.
- Comprovantes (PDF, JPG, PNG, WEBP, até 5 MB) num bucket privado do Storage, com link temporário para abrir e conferência do conteúdo do arquivo.
- Fechamento mensal por CNPJ. Mês fechado não aceita inclusão, alteração, cancelamento nem comprovante. Só o administrador da organização reabre, informando o motivo.
- Relatório consolidado por CNPJ, categoria e unidade, com saldo das contas, pronto para imprimir ou salvar em PDF.
- Valores em centavos inteiros na aplicação e `numeric(14,2)` no banco, sem ponto flutuante (`lib/dinheiro.ts`).
- Migration `20261216100000_financeiro.sql` e 63 novos testes automatizados (129 no total).

## [0.1.1] — 16/12/2026 — Validação manual da Fase 1

### Adicionado

- Modelos de e-mail em português (confirmação de cadastro e recuperação de senha) em `supabase/templates/`.
- Limites de carregamento (`loading.tsx`) em todas as telas do painel e da plataforma.

### Corrigido

- Chamadas ao Supabase falhavam em computadores com antivírus que inspeciona HTTPS: `dev` e `start` usam os certificados do Windows.
- "Sair e trocar de conta" no convite agora volta para o mesmo convite depois do novo login.
- Rótulo "CNPJs ativos" no início do painel.
- Dica sobre o papel de administrador da organização só aparece para quem pode escolhê-lo.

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
