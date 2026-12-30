# Progresso do projeto — Eclésia Gestão

Atualizado em 18/12/2026.

## Preparação para publicação

**Situação:** código pronto. Migration `20261224100000_envio_direto_arquivos.sql` aplicada no projeto de **testes** em 18/12/2026 com autorização do Carlos e validada no navegador e no banco real. Em 30/12/2026 o Carlos criou o projeto de produção (`ecclesia-producao`, ref `wzbqqtziginztikxzqjg`, São Paulo), e o site na Vercel (`ecclesiagestao.vercel.app`), que responde erro 500, provavelmente por falta das variáveis do Supabase.

### Decisões (Carlos, 18/12/2026)

- Vercel; repositório privado no GitHub criado pelo Carlos; endereço da Vercel no início; projeto novo no Supabase para produção (o atual continua como testes).

### Feito

- Envio direto de arquivos ao Storage (documentos até 10 MB e comprovantes até 5 MB), sem passar pelo limite de 4,5 MB da Vercel.
- Conferência do que não vai para o repositório (`.env.local`, senhas das contas de teste, `supabase/.temp`).
- `DEPLOY.md` com o roteiro passo a passo.
- 278 testes passando, tipos, lint e build sem erro.

### Validação (18/12/2026, Supabase de testes, organização "Teste Validação A")

| Teste | Resultado |
| --- | --- |
| resp.filial anexa PDF de 6 MB ao alvará da Filial Norte | Guardado. O arquivo foi para `supabase.co/storage/.../upload/sign`; as chamadas ao site levaram só texto. Abre com os 6 MB inteiros. |
| resp.filial anexa PNG renomeado para `.pdf` | Recusado na conferência do conteúdo; registro marcado como removido e fora da tela. |
| resp.filial registra renovação (versão 3) com PDF | "Versão 3 registrada. 1 arquivo(s) guardado(s)." |
| financeiro anexa PNG a lançamento da Sede Central | "Comprovante anexado." |
| financeiro anexa PNG renomeado para `.pdf` | Recusado; nada aparece na lista. |
| consulta abre o documento | Vê os dados e não tem campo de envio. |
| Endereço do arquivo sem sessão | Redireciona para o login (307), sem o arquivo. |
| Storage, como cada usuário no banco (transação desfeita) | Envio sobre arquivo removido, caminho sem registro e comprovante sem registro: recusados pela RLS. Consulta e outra organização não registram arquivo pendente. Controle (resp.filial registra e envia): aceito. |

Dados de teste deixados: versão 3 do "Alvará de funcionamento — Filial Norte" (com `alvara-renovado.pdf`), `alvara-grande-6mb.pdf` na versão 2 e `foto-teste.png` no lançamento "Dízimos do culto de domingo".

Erro encontrado e corrigido: depois de registrar a renovação, o formulário "Anexar arquivos" ainda mostrava o aviso do envio anterior (da versão 2). Agora o formulário recomeça quando muda a versão vigente. Correção conferida por tipos e lint; não repetida no navegador.

### Banco de produção (30/12/2026, com autorização do Carlos)

- As 16 migrations foram aplicadas em `wzbqqtziginztikxzqjg`; a de privilégios padrão, também no projeto de testes.
- Comparação dos dois bancos: mesmas tabelas, colunas, restrições, gatilhos, políticas, funções e buckets. RLS ligada em todas as tabelas.
- Visitante sem login: nenhum privilégio em tabela; só executa as três funções do formulário público.

### Pendente

- Corrigir as variáveis do Supabase na Vercel e fazer Redeploy (o site responde erro 500).
- Configurar as URLs de login e os modelos de e-mail no Supabase de produção; criar o primeiro administrador.
- Banco de testes: as tabelas antigas ainda têm TRUNCATE, TRIGGER, REFERENCES e MAINTAIN para os papéis da API, sobra do padrão do Supabase (não alcançável pela API). A produção não tem.
- Seguir o `DEPLOY.md` (cada passo externo com autorização).

## Fase 9 — Relatórios (membros)

**Situação:** concluída. Migration aplicada no Supabase em 18/12/2026 com autorização do Carlos, validada no banco real e nas telas.

### Decisões (Carlos, 18/12/2026)

- Nesta fase, só o relatório de membros. Batismos, documentos e o consolidado financeiro ficam para depois; o relatório financeiro que já existe aparece na página de relatórios.
- Tela, impressão (ou PDF pelo navegador) e CSV.
- Vê a unidade quem tem Relatórios e consulta em Membros nela.
- Totais por unidade; listas com nomes só para quem edita membros, e só com nome, data do evento e unidade (aniversário só dia e mês; sem CPF, contato ou endereço; saída sem o motivo).

### Concluído

- Migration `20261223100000_relatorio_membros.sql`: funções `relatorio_membros_resumo` (ativos, inativos, transferidos, entradas, saídas, transferências entre unidades recebidas e enviadas, batizados), `relatorio_membros_funcoes` e `relatorio_membros_lista` (aniversariantes, entradas, saídas). Só leitura; período de até 10 anos.
- Telas: `/painel/relatorios` e `/painel/relatorios/membros` (período, mês dos aniversariantes, imprimir) e o CSV em `/painel/relatorios/membros/csv` (separador ";", proteção contra fórmulas, sem cache). Item "Relatórios" no menu.
- O botão de imprimir passou a ser um componente só (`components/ui/imprimir.tsx`), usado no financeiro, na carta de transferência e nos relatórios. A tela inicial não marca mais módulos como "próximas fases".
- Testes: `relatorio-membros-db.test.ts` (7) e `relatorios.test.ts` (4). Total: 275 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (18/12/2026)

Banco: nenhuma tabela sem RLS; `anon` continua só com as três funções públicas.

Relatório de 01/01/2026 a 18/12/2026 por perfil (impersonação no banco):

| Perfil | Unidades no resumo | Listas com nomes |
| --- | --- | --- |
| adm.org | Filial Norte, Sede Central, Sede Bairro | sim (2 saídas) |
| adm.igreja | Filial Norte, Sede Central | sim (1 saída) |
| resp.filial | Filial Norte | sim (nenhuma no período) |
| secretaria | Sede Bairro | sim (1 saída) |
| consulta | Filial Norte | não |
| financeiro, org B, administrador da plataforma | nenhuma | não |

Os números conferem com os testes das fases anteriores: Pedro saiu da Filial Norte para a Sede Bairro (enviado/recebido) e depois para outra igreja (saída e "transferido" na Sede Bairro).

Telas:

- Secretaria: página "Relatórios" com o card de Membros; relatório com a Sede Bairro e a saída do Pedro na lista; CSV do resumo e das saídas com `text/csv`, nome do arquivo com o período e `Cache-Control: private, no-store`; seção inválida dá 400.
- Consulta: só a tabela por unidade e as funções, com o aviso de que as listas são para quem edita membros; CSV de aniversariantes e saídas pelo endereço direto dá 404.

### Fica para depois

- Relatórios de batismos, de documentos e consolidado financeiro.
- Registro de quem baixou cada CSV com nomes (hoje o acesso é conferido, mas o download não fica na auditoria).

## Fase 8 — Notificações

**Situação:** concluída. Migration aplicada no Supabase em 18/12/2026 com autorização do Carlos, validada no banco real e nas telas.

### Decisões (Carlos, 17/12/2026)

- Avisos só no painel. O canal por e-mail não foi decidido e depende de um provedor com domínio verificado; o registro de cada aviso já serve para um envio futuro.
- Cada aviso vai para quem pode agir: edição no módulo de origem na unidade (ou CNPJ) e acesso às notificações. A permissão é conferida na leitura: quem perde o acesso deixa de ver.
- Vencimento de documentos sem agendador: ao abrir o painel, o banco cria os avisos que faltam (60, 30 e 15 dias e vencido), um por documento, versão e marco.

### Concluído

- Migration `20261222100000_notificacoes.sql`: `notificacoes` e `notificacoes_leituras`, gatilhos nos pedidos de transferência (pedido e decisão), nas solicitações de cadastro e nas inscrições de batismo (aviso ao chegar, resolvido ao decidir), geração dos avisos de vencimento e as funções `atualizar_notificacoes` e `marcar_notificacoes_lidas`. Pedidos, solicitações e inscrições que já estavam pendentes ganham aviso ao aplicar.
- Tela `/painel/notificacoes` (não lidas ou todas, abrir, marcar todas como lidas), item "Notificações" no menu com o número de avisos em aberto e o sino no topo do celular.
- Testes: `notificacoes-db.test.ts` (8). Total: 264 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (18/12/2026)

Banco: nenhuma tabela sem RLS; `anon` continua só com as três funções públicas; `notificacoes` e `notificacoes_leituras` com uma política cada e só leitura para `authenticated`. Não havia pedidos, solicitações nem inscrições pendentes, então a migration não criou avisos.

Telas:

| Passo | Perfil | Resultado |
| --- | --- | --- |
| Inscrição de batismo "Ana Aviso Teste" pelo link público da Filial Norte | visitante | enviada |
| Ver avisos | resp.filial | menu com "Notificações 1"; aviso da inscrição |
| Abrir o aviso | resp.filial | abriu a inscrição; aviso lido e contador zerado |
| Documento "CRF FGTS Filial Norte (teste de aviso)", emissão 25/11/2026, 30 dias | resp.filial | aviso "vence em 25/12/2026 (15 dias ou menos)" ao abrir o painel |
| Marcar todas como lidas | resp.filial | lista de não lidas vazia, contador zerado |
| Pedido de transferência de Lucas (Filial Norte → Sede Bairro) | adm.igreja | aviso para a secretaria |
| Ver, abrir e recusar com motivo | secretaria | vê só o pedido da sua unidade; ao recusar, o aviso ficou "resolvido" |

Avisos por perfil depois dos testes (impersonação no banco):

| Perfil | Avisos que vê |
| --- | --- |
| adm.org | documento, inscrição, decisão da transferência, pedido (resolvido) |
| adm.igreja | documento, inscrição, decisão da transferência |
| resp.filial | documento, inscrição (não recebe os de transferência: só consulta esse módulo) |
| secretaria (Sede Bairro) | pedido (resolvido) |
| financeiro, consulta, org B, administrador da plataforma | nenhum |

Cada um só lê as próprias leituras. Recusados no banco: administrador da plataforma marcando avisos; gravação direta nas duas tabelas; visitante chamando as funções. Outra organização recebe contagem 0.

Correção feita na validação: o contador do menu era lido pelo leitor de tela como "1 em aberto: 1"; agora é "1 em aberto".

Dados de teste deixados no banco: inscrição "Ana Aviso Teste" (pendente), documento "CRF FGTS Filial Norte (teste de aviso)" e a transferência recusada de Lucas.

### Fica para depois

- Envio por e-mail (depende do provedor e do domínio).
- O número no menu é calculado ao carregar o painel e após as ações; navegar entre páginas não o recalcula.

## Fase 7 — Transferências

**Situação:** concluída. Migration aplicada no Supabase em 17/12/2026 com autorização do Carlos, validada no banco real e nas telas.

### Decisões (Carlos, 17/12/2026)

- Entre unidades da organização: a origem pede e o destino aceita ou recusa (com motivo). Só ao aceitar o membro muda de unidade.
- Para outra igreja (fora do sistema): só o registro da saída, com a carta de transferência para imprimir. O membro passa a "transferido" e o cadastro fica no histórico. Entrada vinda de fora continua pelo cadastro normal.
- Uma pessoa por vez; os familiares registrados na ficha aparecem como lembrete. As funções em exercício são encerradas na data da transferência.
- Antes de aceitar, o destino vê só dados básicos (nome, nascimento, batismo, membro desde); a ficha completa só depois de aceitar.

### Concluído

- Migration `20261221100000_transferencias.sql`: `transferencias_membros`, situação "transferido" nos membros, a regra de mudança de igreja passando a aceitar só a transferência concluída, e as funções `unidades_para_transferencia`, `solicitar_transferencia`, `dados_para_transferencia`, `aceitar_transferencia`, `recusar_transferencia`, `cancelar_transferencia` e `registrar_saida_externa`.
- Telas: `/painel/transferencias` (por situação, com aviso dos pedidos que aguardam a sua decisão), `/painel/transferencias/nova?membro=` (entre unidades ou para outra igreja), `/painel/transferencias/[id]` (pedido, dados básicos, aceitar, recusar, cancelar) e `/painel/transferencias/[id]/carta` (carta para imprimir). Na ficha do membro, o cartão "Transferências" com o histórico e o botão "Transferir membro"; na lista de membros, o filtro "Transferidos".
- O menu do painel some na impressão.
- Testes: `transferencias-db.test.ts` (11). Total: 256 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (17/12/2026)

Banco: nenhuma tabela sem RLS; nenhuma permissão de tabela para `anon`, que continua executando só as três funções públicas (cadastro e batismo); `transferencias_membros` com 1 política, 5 gatilhos e só leitura para `authenticated`.

Telas, com o membro de teste "Pedro Teste Norte" (Filial Norte):

| Passo | Perfil | Resultado |
| --- | --- | --- |
| Pedir para a Sede Bairro (outra igreja) | adm.igreja | pedido criado; a página mostra só os dados básicos e o botão de cancelar |
| Cancelar o pedido | adm.igreja | cancelado, com quem e quando |
| Pedir de novo, com observação | adm.igreja | pedido criado com a observação |
| Ver o pedido e a ficha antes de aceitar | secretaria (Sede Bairro) | aviso "1 pedido aguardando a sua decisão"; ficha do membro dá 404 |
| Recusar sem motivo | secretaria | recusado pela validação, nada gravado |
| Aceitar | secretaria | membro passa para a Sede Bairro; a ficha abre com o histórico das duas transferências |
| Saída para outra igreja com data futura | secretaria | recusada, dados digitados mantidos |
| Saída com data de hoje | secretaria | membro "transferido", carta gerada e aparece no filtro "Transferidos" |

Acesso por perfil depois dos testes (impersonação no banco):

| Perfil | Transferências que vê | Vê a ficha do Pedro |
| --- | --- | --- |
| adm.org | 3 | sim |
| secretaria (Sede Bairro) | 3 | sim |
| adm.igreja, resp.filial, consulta (origem) | 2 (só as entre unidades) | não |
| financeiro, org B, administrador da plataforma | 0 | não |

Recusados no banco: consulta pedindo transferência; administrador da plataforma aceitando; gravação direta na tabela; segunda saída do mesmo membro; dados básicos de um pedido já decidido (nenhuma linha). Auditoria registrou as mudanças sem o texto das observações.

Correções feitas na validação:

- Os dois formulários da página "Transferir membro" tinham campos com o mesmo `id` ("observacao"), e o rótulo de um levava ao campo do outro. Agora cada formulário gera ids próprios (`components/ui/formulario.tsx`), e o campo da saída se chama `observacaoSaida`.
- Quem é de outra unidade não vê o nome de quem pediu (RLS dos usuários); a página mostra "usuário de <unidade>".

### Fica para depois

- Aviso ao destino quando chega um pedido (módulo de Notificações). Hoje a lista de transferências mostra quantos pedidos aguardam a sua decisão.
- Revisão do texto da carta de transferência pela igreja (`app/(painel)/painel/transferencias/[id]/carta/page.tsx`).
- Transferência de família num único pedido.

## Fase 6 — Documentos e licenças

**Situação:** concluída. Migration aplicada no Supabase real em 17/12/2026 (autorizada pelo Carlos) e validada nas telas e no banco.

### Decisões (Carlos, 17/12/2026)

- O documento pertence a uma unidade (alvará, AVCB) ou a um CNPJ (estatuto, certidões), nunca aos dois; isso não muda depois.
- Renovação cria uma nova versão com arquivos e validade próprios; a anterior fica no histórico como substituída e deixa de contar para o vencimento. Nada é apagado.
- Catálogo de tipos por organização, com validade padrão em dias, meses ou anos (ou sem validade) e tipos sugeridos; a versão pode ajustar a validade.
- Um ou mais arquivos por versão, em PDF, JPG ou PNG, até 10 MB cada (até 5 arquivos e 20 MB por envio), num bucket privado.

### Concluído

- Migration `20261220100000_documentos.sql`: `tipos_documento`, `documentos`, `documento_versoes`, `documento_arquivos`, bucket privado `documentos` e as políticas do Storage. Vencimento calculado pelo banco (emissão + validade).
- Telas: `/painel/documentos` (filtros ativos, vencem em 60 dias, vencidos, arquivados, com resumo de vencimentos), `/painel/documentos/novo`, `/painel/documentos/[id]` (situação atual, arquivos, renovação, versões anteriores, dados, arquivar e reativar) e `/painel/documentos/tipos` (catálogo e tipos sugeridos). Arquivos abrem por `/painel/documentos/arquivos/[id]` (link temporário de 60 s).
- A conferência da assinatura dos arquivos passou para `lib/arquivos.ts`, usada pelo financeiro e pelos documentos.
- Limite do corpo das Server Actions e do proxy: 21 MB.
- Testes: `documentos-db.test.ts` (15) e `documentos.test.ts` (6). Total: 245 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (17/12/2026)

| Verificação | Resultado |
| --- | --- |
| Tabelas sem RLS / privilégios de `anon` em tabelas | 0 / 0 |
| Funções que `anon` executa | as mesmas três da Fase 5 (nenhuma nova) |
| Bucket `documentos` | privado, 10 MB, só PDF, JPG e PNG; 2 políticas no Storage, 11 nas tabelas, 20 gatilhos |
| Tipos sugeridos | 9 criados; segundo clique não duplicou |
| Documento sem dono | recusado ("Escolha a unidade ou o CNPJ"); dados mantidos |
| Arquivo falso com extensão .pdf | recusado pela assinatura do conteúdo |
| Versão com PDF e depois PNG anexado | gravados; o arquivo abre por link assinado do Supabase |
| Endereço público do arquivo | recusado (bucket privado) |
| Alvará emitido em 10/01/2026, 1 ano | vence em 10/01/2027, "Vence em 24 dia(s)", aparece em "Vencem em 60 dias" |
| Renovação com emissão no futuro | recusada; número digitado mantido |
| Renovação em 15/12/2026 | versão 2 vigente, vence em 15/12/2027 ("Em dia"); versão 1 substituída no histórico com o arquivo |
| Remover arquivo da versão vigente | some da versão; o da versão anterior continua |
| Arquivar sem motivo / com motivo | recusado / arquivado, sem formulário de renovação, no filtro "Arquivados" |
| Reativar | volta a aceitar renovação |
| Responsável da filial abrindo o estatuto do CNPJ da sede (e o arquivo) pelo endereço | 404 |

Leitura por perfil (documentos / versões / arquivos registrados / objetos no Storage), simulada no banco e desfeita: adm.org 2/3/4/4, adm.igreja (Igreja Central) 2/3/4/4, financeiro (Igreja Central, consulta) 2/3/4/4, resp.filial 1/2/2/2, consulta (Filial Norte) 1/2/2/2, secretaria (Sede Bairro) 0 (vê os 9 tipos), adm.org.b 0, plataforma 0. A auditoria registrou as quatro tabelas.

Não exercitado nas telas (coberto pelos testes de banco): envio de mais de 5 arquivos ou acima de 10 MB, edição dos dados do documento, edição de tipo.

Dados de teste deixados na organização "Teste Validação A": os 9 tipos sugeridos, o documento "Estatuto social da Igreja Teste" (CNPJ da sede, versão 1 com 2 arquivos) e "Alvará de funcionamento — Filial Norte" (versões 1 e 2; o arquivo da versão 2 foi removido).

### Fica para depois

- Avisos automáticos de vencimento (60, 30 e 15 dias) por e-mail ou no painel: módulo de Notificações. Hoje o painel mostra os vencidos e os que vencem em 60 dias.
- **Hospedagem:** na Vercel o corpo de uma requisição é limitado a 4,5 MB, o que já afeta comprovantes de 5 MB e documentos de 10 MB. Antes de publicar, os envios precisam ir direto ao Storage por link assinado.
- Relatório de documentos por unidade e CNPJ (módulo de Relatórios).

## Fase 5 — Batismo

**Situação:** concluída. Migration aplicada no Supabase real em 16/12/2026 (autorizada pelo Carlos) e validada nas telas e no banco.

### Decisões (Carlos, 16/12/2026)

- Ao registrar o batismo: ligar a um membro existente ou criar o membro, por escolha de quem registra; nada é criado sozinho.
- Organização por celebração (data, local, unidade), com "preparação concluída" por candidato.
- Menores de 18 anos podem se inscrever, com nome e telefone do responsável legal e o aceite dado por ele.
- Formulário com dados essenciais (nome, nascimento, CPF opcional, telefone ou e-mail, relação com a igreja, mensagem).

### Concluído

- Migration `20261219100000_batismo.sql` com RLS, privilégios por coluna, gatilhos de fluxo, auditoria e as funções públicas e de condução. Os links públicos ganharam a coluna `finalidade`.
- Telas: `/painel/batismo` (inscrições por situação), `/painel/batismo/inscricoes/[id]` (dados, alertas, aprovar, recusar, preparação, celebração, registro, desistência), `/painel/batismo/celebracoes` (lista, nova, detalhe com candidatos, alterar, encerrar, cancelar) e `/painel/batismo/links`. O formulário público `/formulario/[codigo]` mostra o formulário certo para cada finalidade.
- Testes: `batismo-db.test.ts` (23) e `batismo.test.ts` (9). Total: 224 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Tabelas sem RLS / privilégios de `anon` em tabelas | 0 / 0 |
| Funções que `anon` executa | `consultar_link_cadastro`, `enviar_solicitacao_cadastro`, `enviar_inscricao_batismo` |
| Link da Fase 4 | ficou com finalidade "cadastro"; não aparece no batismo e o link de batismo dá 404 na secretaria |
| Formulário sem login, menor sem responsável | recusado com os dois campos indicados; dados mantidos |
| Menor com responsável | aceito; aceite registrado como "dado pelo responsável" |
| Adulto só com e-mail | aceito |
| Aprovação, preparação, celebração de hoje, agendamento | registram autor e data; aviso de preparação não concluída |
| Registro sem escolha | recusado ("Escolha o que fazer no cadastro de membros") |
| Registro criando membro | membro criado com nascimento, telefone e batismo |
| Registro ligando a membro existente (sugerido pelo nome) | data do batismo foi para a ficha |
| Cancelar celebração com batismos | recusado; encerrar funcionou (Realizada) |
| Auditoria das inscrições | só nomes dos campos (`valores_registrados: false`) |

Leitura por perfil (links de batismo / links de cadastro / celebrações / inscrições), simulada no banco e desfeita: adm.org 1/1/1/2, adm.igreja 1/1/1/2, resp.filial 1/1/1/2, consulta 1/1/1/0, secretaria (outra unidade) 0/0/0/0, financeiro 0, adm.org.b 0, plataforma 0.

Não exercitados nas telas (cobertos pelos testes de banco): recusa, desistência, celebração futura, cancelamento sem batismos.

Dados de teste deixados na organização "Teste Validação A": link "Inscrição para o batismo" (Filial Norte, ativo até 15/01/2027), celebração de 16/12/2026 (realizada), inscrições de Julia Menor Teste (membro criado) e Pedro Teste Norte (ligado ao membro existente, que agora tem batismo em 16/12/2026).

### Fica para depois

- Inscrição feita pela secretaria dentro do painel (hoje só pelo link público).
- Turmas de preparação com aulas e presença.
- Aviso à igreja quando chega uma inscrição (módulo de Notificações).
- Revisão jurídica do texto do aceite do batismo (`lib/consentimento.ts`).

## Fase 4 — Secretaria digital

**Situação:** concluída. Migration aplicada no Supabase real em 16/12/2026 (autorizada pelo Carlos) e validada nas telas e no banco.

### Decisões (Carlos, 16/12/2026)

- Link com data de expiração obrigatória (máximo 1 ano) e limite opcional de envios.
- CPF ou e-mail já existentes: aceitar a solicitação sem revelar ao público e alertar quem analisa; CPF já cadastrado não é aprovado.
- Formulário público igual ao cadastro interno, mais o aceite LGPD.

### Concluído

- Migration `20261218100000_secretaria_digital.sql` com RLS, privilégios por coluna, gatilhos, auditoria mínima e as funções públicas e de análise.
- Telas: `/painel/secretaria` (solicitações por situação), `/painel/secretaria/solicitacoes/[id]` (dados, alerta de duplicado, aprovar, recusar), `/painel/secretaria/links` (lista, novo, detalhe com link para copiar e desativar) e a página pública `/formulario/[codigo]`.
- Testes: `secretaria-db.test.ts` (18) e `secretaria.test.ts` (9). Total: 192 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Tabelas sem RLS | 0 |
| Privilégios de `anon` em tabelas | 0 |
| Funções que `anon` executa | só `consultar_link_cadastro` e `enviar_solicitacao_cadastro` |
| Políticas / gatilhos nas tabelas novas | 4 / 10 |
| Link com limite 0 | recusado no formulário |
| Envio sem login sem aceite | recusado, dados mantidos na tela |
| Envio sem login com CPF de membro existente | aceito com a mesma mensagem genérica (nada revelado) |
| Código inexistente | "Link não encontrado" |
| Alerta de duplicado e tentativa de aprovar | alerta exibido; aprovação recusada |
| Recusa com motivo | registra autor, data e motivo |
| Aprovação | membro criado com os dados enviados, ficha aberta |
| Link desativado | formulário público avisa que não recebe mais cadastros |
| Auditoria das solicitações | só nomes dos campos (`valores_registrados: false`) |

Leitura por perfil (links / solicitações), simulada no banco e desfeita: adm.org 1/2, adm.igreja 1/2, resp.filial 1/2, consulta 1/0, secretaria (outra unidade) 0/0, financeiro 0/0, adm.org.b 0/0, plataforma 0/0.

Dados de teste deixados na organização "Teste Validação A": link "Cadastro de novos membros" (Filial Norte, desativado), 2 solicitações (1 recusada, 1 aprovada) e o membro Lucas Visitante Teste.

### Fica para depois

- Revisão jurídica do texto do aceite (`lib/consentimento.ts`).
- Aviso à igreja quando chega uma solicitação (módulo de Notificações).
- Formulários públicos do Batismo reaproveitando esta base.

## Fase 3 — Membros

**Situação:** concluída. Migration aplicada no Supabase real em 16/12/2026 (autorizada pelo Carlos) e validada nas telas com os perfis de teste.

### Decisões (Carlos, 16/12/2026)

- Perfil consulta: só dados básicos (nome, unidade, situação, funções). Contato, endereço, documentos e família a partir de edição.
- Documentos: CPF opcional (validado, único na organização), sem RG.
- Auditoria de dados de membros: só quais campos mudaram, sem valores.

### Concluído

- Migration `20261217100000_membros.sql` com RLS, privilégios por coluna, gatilhos de validação, auditoria mínima e as funções `salvar_membro` e `alterar_situacao_membro`.
- Telas em `/painel/membros`: lista com filtros, novo, ficha (dados, família, funções, situação e histórico), edição, funções ministeriais (lista, nova, edição, sugeridas).
- Auditoria mostra os registros mínimos ("Campos: …, valores não registrados").
- Testes: `membros-db.test.ts` (19) e `membros.test.ts` (17). Total: 165 testes passando; typecheck, lint e build sem erros.

### Validação no Supabase real (16/12/2026)

- Banco: nenhuma tabela sem RLS; 6 tabelas de membros, 16 políticas, 28 gatilhos; `anon` sem privilégio em tabelas e sem EXECUTE em funções.
- Admin da organização: criou as 11 funções sugeridas; cadastrou membro na Sede Central (CPF inválido recusado mantendo o que foi digitado), editou endereço e batismo, adicionou familiar, atribuiu função, tentou inativar sem motivo (recusado no servidor), inativou com motivo (histórico com data, autor e motivo) e reativou; CPF repetido recusado em outro membro; auditoria mostra só os nomes dos campos.
- Consulta (Filial Norte): vê só o membro da filial, sem dados pessoais nem família; ficha de outra unidade, edição, novo membro → 404; vê o catálogo de funções sem editar.
- Financeiro: sem "Membros" no menu; lista e ficha → 404.
- Responsável (Filial Norte): edita só a filial (dados pessoais visíveis), só pode cadastrar na Filial Norte; membro da sede e "Nova função" → 404.
- Contagens no banco por perfil (membros/dados pessoais/familiares/histórico/funções do membro/catálogo): adm.org 2/2/1/2/1/11; adm.igreja 2/2/1/2/1/11; resp.filial 1/1/0/0/0/11; secretaria (Sede Bairro) 0/0/0/0/0/11; consulta 1/0/0/0/0/11; financeiro 0 em tudo; adm.org.b 0 em tudo; administrador da plataforma 0 em tudo.

### Problemas encontrados na validação e corrigidos

| Problema | Causa | Correção |
| --- | --- | --- |
| Nascimento em 1985 recusado ("Informe uma data válida") | Reaproveitado o validador do financeiro, que só aceita datas a partir de 2000 | Validador próprio de membros, a partir de 1900, com teste |
| Ficha do membro dava erro de servidor | Função de classes de botão estava num módulo de cliente | Movida para `components/ui/botao.ts` (servidor e cliente) |
| Endereço não era salvo | Servidor de desenvolvimento com versão antiga do módulo de schemas em cache | Servidor reiniciado; teste que confere todos os campos do schema |
| Formulário de familiar apertado | Três colunas em cartão estreito | Nome em linha inteira; parentesco e nascimento lado a lado |
| Telefone sem formatação na ficha | Exibido como dígitos | `formatarTelefone` |

### Fica para depois

- Transferência de membros entre igrejas (módulo Transferências).
- Ligar familiar a outro membro cadastrado.
- Foto do membro e documentos anexos.
- Consentimento LGPD nos formulários públicos (secretaria digital).

## Fase 2 — Financeiro

**Situação:** concluída. Migration aplicada no Supabase real em 16/12/2026 (autorizada pelo Carlos) e validada nas telas com os perfis de teste.

### Concluído

- Migration `20261216100000_financeiro.sql`: categorias, contas, lançamentos, comprovantes, fechamentos mensais, bucket privado `comprovantes`, RLS, privilégios por coluna, gatilhos de validação, auditoria e funções de relatório.
- Telas em `/painel/financeiro`: lançamentos (filtros por mês, unidade, tipo e conta, com totais), novo lançamento, detalhe com correção, cancelamento e comprovantes, contas, categorias, fechamentos e relatório.
- Item "Financeiro" no menu, para quem tem ao menos consulta no módulo.
- Testes: 33 de banco (`tests/unit/financeiro-db.test.ts`) e 30 de valores e formulários (`tests/unit/dinheiro.test.ts`). Typecheck, lint e build sem erros.

### Regras de negócio

- O CNPJ do lançamento vem da unidade e não pode ser informado pelo usuário. A conta precisa ser desse CNPJ, e a categoria, do mesmo tipo do lançamento.
- Unidade sem CNPJ responsável não recebe lançamentos.
- Não se lança antes da data do saldo inicial da conta.
- Permissões por unidade: consulta vê; edição lança, corrige, cancela e anexa; administração cadastra contas e categorias e fecha meses. Reabrir mês: só o administrador da organização.
- Quem acessa só parte das unidades de um CNPJ vê totais e saldos apenas dessas unidades (o aviso aparece na tela).

### Validação manual (16/12/2026, Supabase real, organização "Teste Validação A")

| Perfil | Verificado |
| --- | --- |
| Admin da organização | Criou as 18 categorias sugeridas (repetir não duplica), duas contas (uma por CNPJ), lançamentos e comprovante. Conta de outro CNPJ foi recusada. Reabriu o mês com motivo e cancelou um lançamento (saiu dos totais e ficou visível). Relatório com totais e saldos corretos. Tudo apareceu na auditoria |
| Admin da igreja | Fechou novembro no CNPJ 0001. A tela travou o lançamento e um lançamento novo no mês fechado foi recusado pelo banco. Não vê a opção de reabrir |
| Financeiro (Igreja Central) | Vê as duas unidades da igreja e corrigiu um lançamento. Criar conta deu 404; não vê "Nova categoria" nem "Fechar mês" |
| Consulta (Filial Norte) | Vê só o lançamento da filial, sem botões de edição. O lançamento e o comprovante da Sede deram 404, assim como "Novo lançamento" |
| Banco, com o login de cada perfil simulado | Arquivos, lançamentos, contas e categorias visíveis: admin da organização e financeiro 1/2/2/18; consulta 0/1/1/18; secretária, admin da organização B e admin da plataforma 0/0/0/0 |

Também conferido: comprovante com conteúdo diferente do tipo (texto com extensão .pdf) recusado; PDF aberto por link temporário do Storage; valores digitados mantidos quando o formulário volta com erro.

Correção feita na validação: o mês aparecia como "Novembro De 2026" (a classe `capitalize` deixava cada palavra com maiúscula). Agora só a primeira letra é maiúscula (`comMaiuscula` em `lib/datas.ts`).

### Pendente

1. Fica para depois: transferência entre contas (hoje, registrar como despesa numa conta e receita na outra), conciliação bancária, importação de extrato e orçamento.

## Fase 1 — Fundação

**Situação:** concluída, com uma pendência externa: o envio de e-mails (confirmação de cadastro e recuperação de senha) depende de configurar um SMTP com remetente válido no Supabase. Validação manual com todos os perfis feita em 16/12/2026 no Supabase real (ver "Validação manual").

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
| Autenticação: entrar, criar conta, sair | `/entrar`, `/cadastro` | login, senha errada, sair e troca de senha testados no Supabase real; cadastro testado até o envio do e-mail de confirmação |
| Recuperação de senha | `/recuperar-senha`, `/redefinir-senha`, `/auth/callback` | pedido testado (resposta neutra, sem revelar se a conta existe); **e-mail não enviado: SMTP pendente** |
| Convites (entrada na organização) | `/painel/usuarios`, `/convite/[token]` | testado no Supabase real com 7 convites, incluindo conta errada e troca de conta |
| Painel administrativo inicial (menu lateral + celular) | `app/(painel)` | navegado com os 6 perfis, no computador e no celular |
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
- [x] Login, saída, senha errada e troca de senha testados no Supabase real.
- [ ] Envio dos e-mails de confirmação e de recuperação de senha (depende do SMTP; ver README).
- [x] Navegação manual do painel com cada perfil (admin da organização, admin da igreja, responsável, financeiro, secretaria, consulta) em computador e celular.

### Validação manual (16/12/2026, Supabase real)

Contas de teste `*@eclesia-teste.test` criadas direto no banco com e-mail confirmado (o envio de e-mail ainda não funciona); senhas só no arquivo local `tests/manual/contas-de-teste.local.md`, fora do git. Organizações de teste: **Teste Validação A** (2 CNPJs, Igreja Central com Sede Central e Filial Norte, Igreja do Bairro com Sede Bairro) e **Teste Isolamento B** (vazia), criadas em nome do administrador da plataforma.

| Perfil | Acesso dado | Resultado |
| --- | --- | --- |
| Admin da organização | toda a organização | cadastrou CNPJs, igrejas e unidades; recusou CNPJ inválido e segunda sede na mesma igreja; gerou os convites |
| Admin da igreja | Igreja Central | vê só a Igreja Central, as unidades e os CNPJs dela; Auditoria, novo CNPJ, nova igreja e a Igreja do Bairro dão 404; convite forjado para a outra igreja recusado no servidor |
| Responsável pela filial | Filial Norte | vê só a Filial Norte e o CNPJ dela; Usuários dá 404 |
| Financeiro | Igreja Central | vê as 2 unidades e os 2 CNPJs da igreja; financeiro com nível Edição, membros sem acesso |
| Secretaria | Sede Bairro | vê só a Sede Bairro; nenhum CNPJ; módulos de secretaria com Edição, financeiro sem acesso |
| Consulta | Filial Norte | vê só a Filial Norte; tela de edição da unidade dá 404 |
| Admin da organização B | organização B | não vê nada da A; chamando a API do Supabase direto com a sessão dele, leitura da A vem vazia, alteração da igreja da A não muda nada e inclusão de unidade na A é recusada pela RLS |

Também conferido: convite aberto com a conta errada (aviso e troca de conta), menu do celular, dados pessoais e troca de senha (a antiga deixa de funcionar).

### Pendente

1. Configurar SMTP com remetente de domínio próprio (Resend ou Gmail; ver README) e testar os e-mails de confirmação e de recuperação de senha.
2. Criar o repositório no GitHub e o projeto na Vercel (precisa de autorização).

### Erros encontrados e corrigidos

| Erro | Causa | Correção |
| --- | --- | --- |
| `INSERT … RETURNING` recusado pela RLS em CNPJs, igrejas e unidades | A política de leitura procurava o `id` numa função que consultava a própria tabela, e a linha recém-inserida ainda não aparece nessa consulta | As políticas passaram a receber os dados da própria linha (`acessa_unidade(organizacao_id, igreja_id, id)`) |
| Esquema de edição de unidade não compilava | `safeExtend` do Zod 4 não aceita trocar o tipo de um campo | Esquema base sem refinamento, estendido antes do `refine` |
| Lint: `setState` dentro de `useEffect` no menu do celular | Fechar o menu ao navegar com efeito | O estado guarda em qual página o menu foi aberto e fecha sozinho ao mudar de página |
| Símbolo da marca sumia no cabeçalho azul | Mesma cor do fundo | Contorno no símbolo quando o fundo é escuro |
| Login e cadastro falhavam com "Não foi possível concluir agora" | Antivírus (Avast) intercepta HTTPS e o Node não confiava no certificado | `dev` e `start` com `--use-system-ca` |
| Aviso "uncached data outside Suspense" em várias telas | Navegação entre telas do painel sem limite de Suspense abaixo do layout | `loading.tsx` em cada pasta de rota do painel e da plataforma |
| "Sair e trocar de conta" no convite perdia o link | O `sair` sempre voltava para `/entrar` | Campo `proximo` opcional no `sair`, validado por `destinoSeguro` |
| "CNPJs ativas" no início do painel | Rótulo montado com "ativas" fixo | Rótulos completos ("CNPJs ativos") |
| Dica sobre o papel de admin da organização aparecia para quem não pode escolhê-lo | Texto fixo no formulário | Só aparece para o administrador da organização |

### Próximos passos (depois de fechar a Fase 1)

- Testes de tela (Playwright) com um projeto Supabase de testes.
- Termos de uso, política de privacidade e consentimento (LGPD).
- Envio de convites por e-mail (hoje o link é copiado e enviado pelo administrador).
