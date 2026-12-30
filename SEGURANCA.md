# Segurança — Eclésia Gestão

## Princípios

1. **O banco decide.** Toda tabela tem RLS. Tela, menu e Server Actions repetem as checagens para dar uma boa experiência, mas a regra final é a do PostgreSQL.
2. **Sem chave secreta na aplicação.** Não há cliente com `service_role`. `lib/env.ts` recusa chaves secretas em variáveis `NEXT_PUBLIC_`.
3. **Identidade só do token.** As funções usam `auth.uid()`. Nenhuma informação de autorização vem do navegador (a organização ativa é conferida contra os vínculos ativos).
4. **Privilégio mínimo.** `anon` não tem nenhum privilégio em tabelas e só executa as três funções públicas dos links (abaixo). `authenticated` recebe só as colunas necessárias: por exemplo, não pode alterar `organizacao_id`, `cnpj` nem `igreja_id`, e não pode ler `convites.token_hash`.
5. **Nada de exclusão de histórico.** Registros são inativados, a exclusão é bloqueada por gatilho e a auditoria é imutável.

## Perfis de acesso

| Perfil | Onde atua | Observações |
| --- | --- | --- |
| Administrador da plataforma | Cadastro das organizações | Cria a organização, convida o primeiro administrador, suspende e reativa. **Não vê** igrejas, unidades, CNPJs, usuários, auditoria nem (nas próximas fases) membros e documentos. |
| Administrador da organização | Toda a organização | Nível 3 em todos os módulos. Único que cria igrejas, denominações e CNPJs, altera papéis e define ajustes individuais. |
| Administrador da igreja | Igrejas recebidas como "igreja inteira" | Edita a igreja e as unidades dela, cria unidades, convida e concede acesso para papéis abaixo do seu. |
| Responsável pela filial | Unidades recebidas | Opera a unidade. Consulta a estrutura. |
| Financeiro | Unidades recebidas | Financeiro (edição), consulta da estrutura e de documentos. |
| Secretaria | Unidades recebidas | Membros, secretaria digital, batismo, transferências e documentos. |
| Consulta | Unidades recebidas | Somente leitura. |

### Matriz padrão (0 sem acesso · 1 consulta · 2 edição · 3 administração)

| Módulo | Adm. org. | Adm. igreja | Resp. filial | Financeiro | Secretaria | Consulta |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| organizacional | 3 | 2 | 1 | 1 | 1 | 1 |
| usuarios | 3 | 3 | 1 | 0 | 0 | 0 |
| financeiro | 3 | 3 | 2 | 2 | 0 | 1 |
| documentos | 3 | 3 | 2 | 1 | 2 | 1 |
| membros | 3 | 3 | 2 | 0 | 2 | 1 |
| secretaria | 3 | 3 | 2 | 0 | 2 | 1 |
| batismo | 3 | 3 | 2 | 0 | 2 | 1 |
| transferencias | 3 | 3 | 1 | 0 | 2 | 1 |
| notificacoes | 3 | 3 | 1 | 0 | 2 | 0 |
| relatorios | 3 | 3 | 1 | 1 | 1 | 1 |
| auditoria | 3 | 1 | 0 | 0 | 0 | 0 |

A matriz fica na tabela `papel_permissoes`. Mudar a matriz é mudar a hierarquia de permissões, então **exige autorização** (Documento Mestre, seção 14).

### Como o nível efetivo é calculado (`eclesia.nivel_permissao`)

1. Sem vínculo ativo, ou com a organização suspensa: 0.
2. Administrador da organização: 3.
3. Senão, o maior nível entre os acessos que cobrem a unidade (igreja inteira ou a própria unidade), usando o papel do acesso ou, se ele não tiver, o papel padrão do vínculo.
4. Sem acesso à unidade: 0, e nenhum ajuste individual libera.
5. Com acesso, um ajuste individual substitui o nível. O ajuste da unidade vence o geral.

### Regras contra escalada de privilégio

- Ninguém concede papel de hierarquia igual ou superior à própria. Só o administrador da organização convida administradores (da organização ou de igreja).
- O administrador da igreja só convida e concede acesso dentro das igrejas que administra.
- A organização sempre mantém pelo menos um administrador ativo.
- Vínculo suspenso ou organização suspensa perdem o acesso na hora (as funções de segurança conferem a situação a cada consulta).

## Convites

- O token tem 64 caracteres hexadecimais (2 UUID v4), é mostrado **uma vez** e fica guardado só como hash SHA-256.
- Vale por 7 dias, tem uso único e só pode ser aceito pela conta com o **mesmo e-mail** do convite.
- Um convite novo para o mesmo e-mail cancela o anterior.
- O cadastro de conta não revela se um e-mail já existe, e a recuperação de senha responde igual exista ou não a conta.

## Aplicação web

- Cabeçalhos: CSP restritiva, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` e HSTS em produção (`next.config.ts`).
- O redirecionamento após login (`?proximo=`) aceita só caminhos internos (`lib/rotas.ts`, com testes).
- Cookies de sessão httpOnly (`@supabase/ssr`). O cookie da organização ativa só guarda a preferência.
- Senhas: mínimo de 8 caracteres, com letras e números. Nunca voltam para a tela nem vão para registros.
- Erros técnicos do banco não aparecem para o usuário (`lib/erros-banco.ts`).

## Financeiro

- O CNPJ do lançamento nunca vem do formulário: o banco o deriva da unidade. A organização vem sempre da sessão.
- Comprovantes ficam num bucket privado. Para abrir, o servidor confere o acesso e gera um link de 60 segundos. O tipo do arquivo é conferido pela assinatura do conteúdo, e não só pelo que o navegador informa.
- Nada é excluído: lançamentos são cancelados com motivo, e comprovantes são marcados como removidos (o arquivo fica guardado). Tudo passa pela auditoria.
- Mês fechado bloqueia alterações no banco, não só na tela. Reabrir exige ser administrador da organização e informar o motivo.

## Privilégios padrão do banco

- Alguns projetos do Supabase liberam sozinhos toda tabela e função nova para `anon` e `authenticated`. A primeira migration desliga isso, e cada migration concede só o necessário.
- `tests/unit/privilegios-db.test.ts` confere que o resultado é o mesmo num projeto aberto e num fechado.

## Envio de arquivos (documentos e comprovantes)

- O arquivo vai do navegador direto ao Storage, por um link de envio assinado que o servidor gera com a sessão do usuário (nunca com chave secreta).
- Antes do link, o banco registra o arquivo como `pendente` e confere permissão, versão vigente ou lançamento editável, tipo e tamanho. A política do Storage só aceita envio para um caminho com registro pendente.
- Depois do envio, o servidor baixa o arquivo e confere tamanho e assinatura do conteúdo. O banco só ativa se o objeto existe com o mesmo tamanho e tipo. Se não conferir, o registro fica como removido.
- Arquivo pendente não aparece nas telas nem abre pelo endereço de download.

## Documentos e licenças

- Arquivos ficam no bucket privado `documentos`, no caminho `organização/documento/versão/arquivo`. Para abrir, o servidor confere o acesso e gera um link de 60 segundos. Tipo conferido pela assinatura do conteúdo.
- O Storage só aceita o envio de um arquivo registrado como pendente em `documento_arquivos`, por quem edita o documento; não há política de alteração nem de exclusão.
- Documento de CNPJ: o acesso vem das unidades ligadas ao CNPJ (o administrador da organização vê todos). Unidade sem CNPJ não dá acesso aos documentos do CNPJ da sede.
- Nada é excluído: versões antigas ficam como substituídas, arquivos como removidos e documentos como arquivados. Tudo passa pela auditoria.

## Relatórios

- Os números e as listas vêm de funções do banco que filtram as unidades pelo acesso do usuário a Relatórios e ao módulo de origem; a tela e o CSV usam as mesmas funções.
- Listas com nomes só para quem edita membros na unidade, com o mínimo: nome, data do evento e unidade. Aniversário sem o ano, saída sem o motivo.
- O CSV é gerado na hora, com `Cache-Control: private, no-store`, e células iniciadas por = + - @ recebem um apóstrofo (proteção contra fórmulas em planilhas).

## Notificações

- O aviso não guarda destinatário: a cada leitura a RLS confere se o usuário ainda edita o módulo de origem naquela unidade ou CNPJ e tem acesso às notificações. Quem perde o acesso deixa de ver os avisos e os nomes que eles trazem.
- Títulos com nomes de pessoas só aparecem para quem já pode ler o registro de origem.
- Abrir um aviso só leva a endereços internos do painel (formato conferido no banco e na ação).
- O administrador da plataforma e outras organizações não veem nem marcam avisos.

## Transferências

- Ninguém grava direto na tabela: as funções conferem a edição na unidade de origem (pedir, cancelar, saída para outra igreja) ou de destino (aceitar, recusar). Quem só consulta vê o pedido, mas não decide.
- Mudar o membro de igreja só pela transferência aceita, conferido por gatilho no banco.
- Antes de aceitar, o destino não lê a ficha (RLS dos membros): vê só nome, nascimento, batismo e "membro desde", por função, e só enquanto o pedido está pendente. Depois de aceitar, o membro é da unidade de destino e a origem perde o acesso à ficha; fica com o histórico da transferência (nome e unidades).
- Para escolher o destino, quem usa transferências vê nome e igreja das unidades ativas da organização (só isso).

## Links públicos: secretaria digital e batismo (acesso público)

Os formulários públicos exigem que visitantes sem login enviem dados. Isso foi resolvido sem abrir nenhuma tabela ao público:

- `anon` executa só três funções: `consultar_link_cadastro(codigo)` (título, finalidade, organização, unidade e situação do link), `enviar_solicitacao_cadastro(codigo, dados, aceite, versão)` e `enviar_inscricao_batismo(codigo, dados, aceite, versão)`. Cada função de envio só aceita links da própria finalidade. O teste de conformidade tem a lista fechada dessas funções; qualquer outra aberta ao público faz o teste falhar.
- O código do link tem 64 caracteres aleatórios, gerados pelo banco. Código inexistente não revela nada.
- O envio só é aceito com link ativo, dentro da validade (no máximo 1 ano), dentro do limite de envios (opcional) e com no máximo 30 envios por hora por link. A aplicação tem também um campo invisível contra robôs.
- O envio vira uma solicitação **pendente**; nunca cria membro. Aprovar exige edição na secretaria (unidade do link) e edição em membros (unidade escolhida). Recusar exige motivo.
- O público não fica sabendo se a pessoa já é membro. Quem analisa vê o alerta de possível duplicado (CPF, e-mail, nome e nascimento, outras pendentes) sem ver dados de unidades a que não tem acesso. CPF já cadastrado não pode ser aprovado.
- Solicitações têm dados pessoais: só quem tem edição na secretaria da unidade lê. A auditoria guarda só os nomes dos campos.
- O aceite do uso dos dados (LGPD) é obrigatório e fica registrado com data e versão do texto (`lib/consentimento.ts`).

### Batismo

- Inscrição pelo link nunca é aprovada sozinha: aprovar, recusar (com motivo), registrar preparação, agendar e registrar o batismo são feitos por quem tem edição no módulo de batismo da unidade, e cada passo grava quem fez e quando.
- Ao registrar o batismo, ligar a um membro ou criar um membro exige também edição em membros na unidade dele. Nada no cadastro de membros muda sem a escolha de quem registra.
- **Menores de 18 anos** (LGPD, art. 14): o banco calcula a idade pela data de nascimento e exige nome e telefone do responsável legal; o aceite fica registrado como dado pelo responsável.
- Inscrições (dados pessoais, inclusive de menores) só para quem edita o batismo na unidade; consulta vê só links e celebrações. A auditoria das inscrições guarda só os nomes dos campos.

## LGPD

- Fase 1: dados pessoais apenas de usuários (nome, e-mail, telefone opcional). Cada usuário vê o próprio perfil, e os administradores veem os perfis de quem está sob sua gestão.
- O administrador da plataforma não lê dados internos das organizações.
- A auditoria guarda dados alterados das tabelas de estrutura, acesso e financeiro. Nas tabelas de membros com dados pessoais, guarda só os nomes dos campos alterados, sem valores (decisão do Carlos, Fase 3).
- Membros (Fase 3): o perfil consulta vê só nome, unidade, situação e funções ministeriais. Contato, endereço, CPF, família e histórico de situação exigem edição na unidade, e isso é aplicado pela RLS. CPF é opcional e RG não é coletado (minimização). Inativar exige motivo e fica no histórico.
- Fase 4: consentimento registrado nos formulários públicos (data e versão do texto). O texto precisa de revisão jurídica.
- Fase 5: no batismo, o aceite de menores é dado pelo responsável legal e registrado assim.
- **Pendente para fases futuras:** termo de uso e política de privacidade, revisão jurídica do texto do aceite e procedimento de exclusão ou anonimização a pedido do titular. Hoje um usuário com vínculo não pode ser excluído do Auth, pois o histórico é preservado.

## Checklist para cada nova tabela

1. Incluir `organizacao_id` com FK composta para os relacionamentos.
2. Ligar a RLS e criar políticas para cada comando permitido.
3. Conceder privilégios por coluna, sem nada para `anon` (acesso público só por função, com justificativa e no teste de conformidade).
4. Adicionar os gatilhos de carimbo, trava de organização e auditoria (e o bloqueio de exclusão, se for histórico).
5. Escrever o teste de isolamento. O teste de conformidade já cobre as regras gerais.
