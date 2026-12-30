# Banco de dados — Eclésia Gestão

PostgreSQL (Supabase). Migrations versionadas e incrementais em `supabase/migrations/`. **Nunca edite uma migration já aplicada em produção**: crie uma nova.

## Migrations da Fase 1

| Arquivo | Conteúdo |
| --- | --- |
| `20261214095900_privilegios_padrao.sql` | Fecha os privilégios padrão do schema public: nada nasce liberado para `anon`, `authenticated` ou `service_role` |
| `20261214100000_base.sql` | Schema privado `eclesia`, funções utilitárias (carimbo, trava de organização, bloqueio de exclusão, validação de CNPJ), `perfis`, `administradores_plataforma` |
| `20261214100100_estrutura_organizacional.sql` | `organizacoes`, `denominacoes`, `pessoas_juridicas`, `igrejas`, `unidades` |
| `20261214100200_usuarios_e_permissoes.sql` | `modulos`, `papeis`, `papel_permissoes`, `organizacao_usuarios`, `acessos_usuario`, `permissoes_individuais`, `convites` |
| `20261214100300_seguranca_rls.sql` | Funções de segurança, políticas RLS e privilégios |
| `20261214100400_auditoria.sql` | `auditoria` e gatilhos de registro |
| `20261214100500_funcoes_api.sql` | Funções chamadas pela aplicação (RPC) |

## Migrations da Fase 2

| Arquivo | Conteúdo |
| --- | --- |
| `20261216100000_financeiro.sql` | `categorias_financeiras`, `contas_financeiras`, `lancamentos`, `lancamento_anexos`, `fechamentos_mensais`, bucket `comprovantes` e suas políticas, funções `nivel_maximo`, `nivel_no_cnpj`, `mes_fechado`, `nivel_no_lancamento`, `lancamento_editavel`, `pode_acessar_comprovante` e a API `reabrir_fechamento`, `resumo_financeiro`, `saldos_contas`, `meus_cnpjs_com_nivel` |

### Financeiro: regras no banco

- Valores `numeric(14,2)`, sempre positivos no lançamento; o tipo diz se entra ou sai. A aplicação lê e grava como texto e converte para centavos.
- `lancamentos.pessoa_juridica_id` é preenchido pelo gatilho a partir da unidade (sem privilégio de escrita). A FK composta `(conta_id, pessoa_juridica_id)` garante que a conta é do mesmo CNPJ.
- Gatilho `validar_lancamento`: unidade com CNPJ e ativa, categoria do mesmo tipo e ativa, conta ativa, data a partir do saldo inicial, mês aberto (data antiga e nova), cancelado não muda, cancelar não altera os demais campos.
- `fechamentos_mensais`: um fechamento ativo por CNPJ e mês. Reaberto não volta a fechar: registra-se um novo fechamento.
- `contas_financeiras`: o saldo inicial não muda se houver mês fechado a partir dele.
- `lancamento_anexos`: o caminho precisa ser `{organizacao}/{lancamento}/…`. Só pode ser marcado como removido.
- Storage `comprovantes`: privado, 5 MB, PDF/JPG/PNG/WEBP. Leitura de quem vê o lançamento e envio de quem edita (lançamento ativo e mês aberto). Sem política de alteração nem de exclusão.
- `resumo_financeiro` e `saldos_contas` rodam com a permissão de quem chama (RLS) e devolvem valores como texto.

## Migrations da Fase 3

| Arquivo | Conteúdo |
| --- | --- |
| `20261217100000_membros.sql` | `funcoes_ministeriais`, `membros`, `membros_dados_pessoais`, `membros_familiares`, `membro_funcoes`, `membros_situacoes`, funções `cpf_valido`, `nivel_no_membro`, `registrar_auditoria_minima` e a API `salvar_membro`, `alterar_situacao_membro` |

### Membros: regras no banco

- Dados básicos (`membros`: nome, unidade, membro desde, situação) e dados pessoais (`membros_dados_pessoais`: nascimento, sexo, estado civil, CPF, contato, endereço, batismo, igreja anterior, observações) ficam em tabelas separadas. A RLS libera os básicos e as funções exercidas a partir de **consulta (nível 1)** na unidade do membro; dados pessoais, família e histórico de situação só a partir de **edição (nível 2)**.
- CPF opcional, validado pelos dígitos (`eclesia.cpf_valido`, mesma regra de `lib/cpf.ts`) e único por organização. RG não é coletado.
- `salvar_membro` grava básicos e pessoais na mesma transação, com a permissão de quem chama.
- A situação não tem privilégio de escrita: só muda por `alterar_situacao_membro`, que exige edição na unidade e motivo (5 a 500 caracteres) para inativar, e grava `membros_situacoes` (só leitura).
- Mudar a unidade só dentro da mesma igreja (para outra igreja, a futura transferência). Unidade nova precisa estar ativa e o usuário precisa editar nela.
- Familiar removido não volta; função ministerial só é atribuída se ativa e a membro ativo, uma vez em exercício; encerrar = data de fim.
- Datas no futuro são recusadas. Nada é excluído.

## Migrations da Fase 4

| Arquivo | Conteúdo |
| --- | --- |
| `20261218100000_secretaria_digital.sql` | `links_cadastro`, `solicitacoes_cadastro`, gatilhos de validação e a API `consultar_link_cadastro` e `enviar_solicitacao_cadastro` (públicas), `duplicidades_da_solicitacao`, `aprovar_solicitacao_cadastro`, `recusar_solicitacao_cadastro` |

### Secretaria digital: regras no banco

- `links_cadastro`: código de 64 caracteres gerado pelo banco; validade obrigatória, futura e de no máximo 1 ano; limite de envios opcional (1 a 10.000); envios contados só pela função de envio. Código e unidade não mudam; desativado não volta.
- `solicitacoes_cadastro`: mesmos campos e verificações dos dados pessoais de membros, mais mensagem e aceite (data e versão). Entra só por `enviar_solicitacao_cadastro` (sempre pendente) e muda só por aprovar ou recusar; depois de analisada, não muda mais. Os dados enviados nunca mudam.
- `aprovar_solicitacao_cadastro` cria o membro e os dados pessoais (com o analista como autor) e liga a solicitação ao membro. Recusa CPF já cadastrado.
- Leitura: links a partir de consulta na secretaria (unidade do link); solicitações só a partir de edição.

## Migrations da Fase 5

| Arquivo | Conteúdo |
| --- | --- |
| `20261219100000_batismo.sql` | `finalidade` nos links públicos (cadastro ou batismo), `celebracoes_batismo`, `inscricoes_batismo`, `eclesia.hoje()` (data em Brasília) e as funções `enviar_inscricao_batismo` (pública), `duplicidades_da_inscricao`, `aprovar_inscricao_batismo`, `recusar_inscricao_batismo`, `registrar_preparacao_batismo`, `agendar_inscricao_batismo`, `desistir_inscricao_batismo`, `registrar_batismo`, `encerrar_celebracao_batismo`, `cancelar_celebracao_batismo` |

### Batismo: regras no banco

- Links públicos: a coluna `finalidade` não muda; as políticas usam o módulo da finalidade (`eclesia.modulo_do_link`): `secretaria` para cadastro, `batismo` para inscrição.
- `inscricoes_batismo`: nascimento obrigatório, telefone ou e-mail, relação com a igreja. Menor de 18 anos exige responsável (nome e telefone) e o aceite fica como dado por ele. Entra só pela função pública (sempre pendente); os dados enviados nunca mudam.
- Situações: pendente → aprovada ou recusada (motivo); aprovada → batizada ou desistiu (motivo). Recusada, desistiu e batizada não mudam mais. Preparação concluída (data entre a inscrição e hoje) e celebração só para aprovadas.
- `celebracoes_batismo`: data até 2 anos à frente; agendada → realizada (encerrar, a partir da data; quem ficou sem registro volta a aguardar) ou cancelada (motivo; só sem batismos registrados). Realizada ou cancelada não muda; a unidade nunca muda.
- `registrar_batismo`: só a partir da data da celebração. Liga a um membro (a data vai para a ficha; recusa se a ficha já tem outra data), cria o membro com os dados da inscrição (recusa CPF já cadastrado) ou só registra. Ligar ou criar exige edição em membros na unidade.
- Leitura: celebrações a partir de consulta no batismo; inscrições só a partir de edição.

## Migrations da Fase 6

| Arquivo | Conteúdo |
| --- | --- |
| `20261220100000_documentos.sql` | `tipos_documento`, `documentos`, `documento_versoes`, `documento_arquivos`, bucket privado `documentos`, `eclesia.nivel_documento`, `eclesia.nivel_no_documento`, `eclesia.vencimento` e `eclesia.pode_acessar_arquivo_documento` |

### Documentos: regras no banco

- `documentos`: de uma unidade **ou** de um CNPJ (nunca os dois); isso não muda. Tipo inativo e unidade inativa não recebem documentos novos. Arquivar exige motivo; reativar limpa o motivo.
- `versao_atual`, `emitido_em` e `vence_em` do documento são copiados da versão vigente pelo banco; o usuário não os grava.
- `documento_versoes`: o banco numera (1, 2, 3…), calcula o vencimento (emissão + dias, meses ou anos; sem validade = sem vencimento) e marca a anterior como substituída. Emissão no futuro é recusada; documento arquivado não recebe versão. Versão registrada não muda.
- `documento_arquivos`: PDF, JPG ou PNG, até 10 MB; só a versão vigente de documento ativo recebe ou perde arquivos; arquivo só é marcado como removido.
- Permissão (módulo `documentos`): documento de unidade usa o nível na unidade; documento de CNPJ, o maior nível entre as unidades do CNPJ. Consulta (1) lê; edição (2) cadastra, renova, envia e arquiva; o catálogo de tipos exige administração (3).
- Auditoria completa nas quatro tabelas (documentos da organização, sem dados pessoais).

## Migrations da Fase 9

| Arquivo | Conteúdo |
| --- | --- |
| `20261223100000_relatorio_membros.sql` | `eclesia.unidades_do_relatorio_de_membros`, `eclesia.validar_periodo` e as funções `relatorio_membros_resumo`, `relatorio_membros_funcoes` e `relatorio_membros_lista` |
| `20261224100000_envio_direto_arquivos.sql` | Situação `pendente` em `documento_arquivos` e `lancamento_anexos`, `eclesia.objeto_confere` e as regras de ativação e de envio ao Storage (envio direto pelo navegador) |

### Relatório de membros: regras no banco

- Só funções de leitura. A unidade entra com `relatorios` >= 1 e `membros` >= 1; as listas com nomes exigem `membros` >= 2.
- Período obrigatório, início até o fim e no máximo 10 anos. Saídas contam inativações e transferências para outra igreja registradas em `membros_situacoes`; transferências entre unidades contam pela data da transferência concluída.
- A data de batismo (dado pessoal) entra só como total para quem tem consulta.

## Migrations da Fase 8

| Arquivo | Conteúdo |
| --- | --- |
| `20261222100000_notificacoes.sql` | `notificacoes`, `notificacoes_leituras`, gatilhos em `transferencias_membros`, `solicitacoes_cadastro` e `inscricoes_batismo`, `eclesia.gerar_avisos_vencimento` e as funções `atualizar_notificacoes` e `marcar_notificacoes_lidas` |

### Notificações: regras no banco

- Um aviso por evento (`chave` única): pedido e decisão de transferência, solicitação de cadastro, inscrição de batismo e documento por versão e marco (60, 30, 15 dias ou vencido).
- O aviso é da unidade ou do CNPJ, não de um usuário. Lê quem tem edição (2) no módulo de origem e acesso (1) às notificações ali (`eclesia.pode_ver_notificacao`).
- Decidir o pedido, a solicitação ou a inscrição marca o aviso como resolvido. Renovar ou arquivar o documento resolve o aviso de vencimento na próxima geração.
- `atualizar_notificacoes` gera os avisos de vencimento da organização e conta os avisos em aberto do usuário; `marcar_notificacoes_lidas` grava a leitura só do próprio usuário e só nos avisos que ele vê.
- Sem gravação direta pelo navegador nas duas tabelas.

## Migrations da Fase 7

| Arquivo | Conteúdo |
| --- | --- |
| `20261221100000_transferencias.sql` | `transferencias_membros`, situação `transferido` em `membros` e `membros_situacoes`, nova versão de `eclesia.validar_membro` e as funções `unidades_para_transferencia`, `solicitar_transferencia`, `dados_para_transferencia`, `aceitar_transferencia`, `recusar_transferencia`, `cancelar_transferencia`, `registrar_saida_externa` |

### Transferências: regras no banco

- `transferencias_membros`: interna (unidade de destino) ou externa (igreja de destino); uma pendente por membro. Situações: pendente → concluída, recusada (motivo) ou cancelada; a externa já nasce concluída. Decidida não muda; os dados do pedido nunca mudam.
- Sem políticas de gravação: só as funções gravam. Pedir, cancelar e registrar saída exigem edição em transferências na unidade de origem (a unidade atual do membro); aceitar e recusar, na unidade de destino. Lê quem tem consulta na origem ou no destino.
- Aceitar: confere que o membro continua ativo e na unidade de origem, encerra as funções em exercício e muda a unidade. `eclesia.validar_membro` só deixa o membro mudar de igreja se houver uma transferência concluída nesta mesma transação para aquela unidade.
- Saída externa: data até hoje; o membro passa a `transferido` com registro em `membros_situacoes`; reativar segue pela situação do membro.
- `nome_membro` guarda o nome no momento do pedido, para a origem continuar lendo o histórico. Nascimento e batismo só por `dados_para_transferencia`, enquanto pendente e para quem tem edição de um dos lados.
- Auditoria mínima (só nomes dos campos).

## Convenções

- Chave primária UUID (`gen_random_uuid()`); só a auditoria usa `bigint identity`.
- Campos de auditoria em toda tabela de negócio: `criado_em`, `criado_por`, `atualizado_em`, `atualizado_por`, preenchidos **pelo banco** (gatilho `carimbar_registro`).
- `organizacao_id` em toda tabela de dados de cliente. Ele não pode ser alterado (gatilho `impedir_troca_de_organizacao`).
- **Chaves estrangeiras compostas** `(id, organizacao_id)`: nenhum relacionamento atravessa organizações, nem por erro da aplicação.
- Situação (`ativa`/`inativa`, `ativo`/`suspenso`) no lugar de exclusão. Exclusão bloqueada por gatilho nas tabelas históricas.
- Nomes únicos sem diferença de maiúsculas/minúsculas (índices em `lower(trim(nome))`).
- Valores financeiros (próximas fases): `numeric(14,2)` no banco e centavos inteiros na aplicação. Um teste garante que nenhuma coluna usa ponto flutuante.

## Entidades

```
organizacoes (tenant)
 ├─ denominacoes
 ├─ pessoas_juridicas (CNPJs)         raiz + matriz calculadas a partir do CNPJ
 ├─ igrejas ──► denominacoes (opcional)
 │   └─ unidades (sede | filial | congregacao | ponto_de_pregacao)
 │        ├─ unidade_superior_id ──► unidades (mesma igreja, sem ciclos)
 │        └─ pessoa_juridica_id  ──► pessoas_juridicas (CNPJ do livro caixa)
 ├─ organizacao_usuarios (vínculo usuário ↔ organização, papel padrão)
 │   ├─ acessos_usuario (igreja inteira OU unidade, papel opcional)
 │   └─ permissoes_individuais (módulo, unidade opcional, nível)
 ├─ convites (token só como hash SHA-256)
 └─ auditoria
perfis (1:1 com auth.users) · administradores_plataforma
catálogos: modulos · papeis · papel_permissoes
```

### Regras de integridade

| Regra | Como é garantida |
| --- | --- |
| CNPJ válido (numérico ou alfanumérico) | `check (eclesia.cnpj_valido(cnpj))` |
| CNPJ único na organização | `unique (organizacao_id, cnpj)` |
| Uma sede ativa por igreja | índice único parcial `unidades_uma_sede_ativa` |
| Sede não fica abaixo de outra unidade | `check` |
| Unidade superior da mesma igreja | FK `(unidade_superior_id, igreja_id)` |
| Sem ciclos na hierarquia | gatilho `impedir_ciclo_de_unidades` |
| Unidade não muda de igreja | sem privilégio de UPDATE em `igreja_id` |
| CNPJ não muda | sem privilégio de UPDATE em `cnpj` |
| Acesso por igreja **ou** unidade | `check (num_nonnulls(igreja_id, unidade_id) = 1)` |
| Um convite pendente por e-mail e organização | índice único parcial |

## Funções

### Schema privado `eclesia` (usadas pelas políticas)

`eh_admin_plataforma`, `papel_na_organizacao`, `eh_membro`, `eh_admin_organizacao`, `meus_vinculos`, `acessa_unidade`, `acessa_igreja`, `unidades_acessiveis`, `igrejas_administradas`, `pessoas_juridicas_de_unidades_acessiveis`, `nivel_permissao`, `vinculos_visiveis`, `usuarios_visiveis`, `pode_gerir_acesso`.

Todas usam `security definer`, `search_path = ''` e nomes qualificados. A identidade vem só de `auth.uid()`.

> As políticas de SELECT recebem os dados da **própria linha** (`acessa_unidade(organizacao_id, igreja_id, id)`) em vez de procurar o `id` numa lista. Assim funcionam também no `INSERT … RETURNING`, quando a linha nova ainda não aparece numa consulta à tabela.

### API (schema `public`, só para `authenticated`)

| Função | Quem usa | O que faz |
| --- | --- | --- |
| `criar_organizacao(nome, tipo, email_admin)` | admin da plataforma | Cria a organização e o convite do primeiro administrador. Devolve `{organizacao_id, token}` |
| `alterar_situacao_organizacao(id, situacao)` | admin da plataforma | Suspende ou reativa |
| `criar_convite(org, email, papel, igrejas[], unidades[])` | admin da organização / da igreja | Gera o convite (com regras de hierarquia) e devolve o token |
| `cancelar_convite(id)` | quem criou / admin da organização | Cancela um convite pendente |
| `consultar_convite(token)` | convidado logado | Dados para a tela do convite (e-mail mascarado) |
| `aceitar_convite(token)` | convidado logado | Cria o vínculo e os acessos. Exige o mesmo e-mail, prazo válido e uso único |
| `alterar_vinculo(id, papel, situacao)` | admin da organização | Muda o papel ou a situação. A organização nunca fica sem administrador ativo |
| `minhas_permissoes(org)` | todos | Maior nível por módulo (para o menu) |
| `minhas_igrejas_administradas(org)` | todos | Igrejas em que pode criar unidades |
| `minhas_unidades_com_nivel(org, modulo, nivel)` | todos | Unidades com pelo menos o nível pedido |

## Auditoria

Gatilho `registrar_auditoria` (AFTER INSERT/UPDATE/DELETE) em organizações, denominações, CNPJs, igrejas, unidades, vínculos, acessos, permissões individuais, convites, administradores da plataforma todas as tabelas do financeiro, `funcoes_ministeriais`, `links_cadastro` e `celebracoes_batismo`. Guarda o usuário, a tabela, o registro, a operação e os dados antes e depois. O hash do token nunca é guardado, e alterações que só mudam o carimbo não geram registro. A tabela é imutável: UPDATE, DELETE e TRUNCATE são bloqueados por gatilho.

Nas tabelas com dados pessoais de membros e em `solicitacoes_cadastro` e `inscricoes_batismo`, o gatilho é `registrar_auditoria_minima`: guarda quem, quando, a tabela, o registro e **só os nomes dos campos alterados** (`campos_alterados`, `valores_registrados: false`), nunca os valores.

## Testes do banco

`npm test` aplica todas as migrations num PostgreSQL em memória (PGlite), com papéis `anon`/`authenticated`, `auth.users` e `auth.uid()` simulados, e roda:

- `tests/unit/conformidade-db.test.ts`: RLS em todas as tabelas, nada para `anon`, `search_path` fixo, trava de organização, política para cada privilégio de escrita, token não legível.
- `tests/unit/isolamento-db.test.ts`: isolamento entre organizações e unidades, perfis, hierarquia, convites, integridade e auditoria.
- `tests/unit/financeiro-db.test.ts`: permissões do financeiro por perfil, isolamento, regras do livro caixa, fechamento mensal, comprovantes no Storage e relatórios.
- `tests/unit/membros-db.test.ts`: o que cada perfil vê e altera em membros, CPF (mesma regra da aplicação), situação com motivo e histórico, familiares, funções e auditoria sem valores pessoais.
- `tests/unit/batismo-db.test.ts`: links por finalidade, inscrição sem login (aceite, contato, menores com responsável, nunca cria membro), quem lê, aprovação manual, preparação, agendamento, registro (ligar, criar, CPF duplicado, data já existente), encerrar e cancelar celebração, desistência e auditoria sem valores.
- `tests/unit/secretaria-db.test.ts`: links (código, validade, limite, desativação), envio sem login (aceite, validação, limite por hora, nunca cria membro), quem lê as solicitações, aprovação, recusa, duplicados e auditoria sem valores.
- `tests/unit/cnpj.test.ts`: a regra de CNPJ da aplicação e a do banco dão o mesmo resultado.
