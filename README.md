# Contrata

Plataforma de contratação de serviços. O cliente pede, o prestador aceita, o pagamento é processado em outro serviço e as duas partes acompanham cada etapa.

É um projeto de estudo. **Nada se conecta à AWS e nenhum valor é cobrado:** as filas (SQS) e o DynamoDB são emulados na sua máquina, e o gateway de pagamento é simulado.

Este README explica **como cada parte funciona**. O **porquê** das escolhas, com alternativas e trade-offs, está em [docs/DECISOES.md](docs/DECISOES.md). Para que serve cada serviço da AWS e quando usar, em [docs/AWS.md](docs/AWS.md).

**Índice:**
[Rodar](#rodar) ·
[Visão geral](#visão-geral) ·
[Vocabulário](#vocabulário) ·
[Passo a passo](#uma-contratação-passo-a-passo) ·
[Cada parte](#como-cada-parte-funciona) ·
[Banco](#o-banco-de-dados) ·
[API](#rotas-da-api) ·
[Falhas](#o-que-acontece-quando-algo-falha) ·
[Testes](#testes) ·
[Problemas comuns](#problemas-comuns) ·
[Como estudar](#por-onde-estudar)

---

## Rodar

Precisa só do Node 22 ou mais novo. Não precisa de Docker nem de conta na AWS.

```bash
npm install
npm run dev
```

Abra http://localhost:3000. As duas contas usam a senha `demo12345`:

| Conta | Papel |
| --- | --- |
| `cliente@demo.dev` | contrata |
| `prestador@demo.dev` | oferece serviços e aceita pedidos |

**Para ver o fluxo completo**, use dois navegadores, um por conta:

1. Como cliente, contrate a **Faxina semanal**.
2. Como prestador, abra *Contratos* e aceite o pedido.
3. A primeira cobrança desse serviço é recusada de propósito.
4. Como cliente, clique em *Tentar pagamento de novo*. Agora é aprovada.
5. Confirme a conclusão e veja o histórico completo.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe tudo |
| `npm test` | Testes unitários e de integração, em um ambiente temporário |
| `npm run e2e` | Faz o build e testa no navegador (usa o Chrome instalado, com portas e banco próprios) |
| `npm run typecheck` | Verifica os tipos |
| `npm run build` | Gera os pacotes de produção |

---

## Visão geral

```mermaid
flowchart LR
  B[Navegador] --> W[Web<br/>Next.js]
  B -->|/api| A[API<br/>Fastify]
  W --> A
  A --> P[(PostgreSQL<br/>contratos + outbox)]
  P --> K[Worker]
  K -->|payment-requests| Q1[[SQS]]
  Q1 --> L[Pagamentos<br/>Lambda]
  L --> D[(DynamoDB)]
  L --> G[Gateway simulado]
  L -->|payment-results| Q2[[SQS]]
  Q2 --> K
```

São quatro programas rodando ao mesmo tempo:

| Programa | Responsabilidade | Onde rodaria na AWS |
| --- | --- | --- |
| **Web** | Mostra as telas | ECS |
| **API** | Recebe as ações, aplica as regras e grava no banco | ECS |
| **Worker** | Leva e traz mensagens entre o banco e as filas | ECS |
| **Pagamentos** | Faz a cobrança | Lambda |

A ideia central: **a API nunca chama pagamentos diretamente**. Ela anota o que precisa ser cobrado, e o resto acontece em segundo plano. Se pagamentos estiver fora do ar, o site continua funcionando.

```
apps/
  web/         telas (Next.js)
  core/        API e worker: mesmo código, dois programas
  payments/    serviço de pagamentos
packages/
  shared/      tipos e validação usados por todos
  messaging/   enviar e receber mensagens do SQS
scripts/       ambiente local e emulador de SQS
tests/         testes de integração
e2e/           testes no navegador
infra/         Terraform de estudo, nunca aplicado
docs/          decisões de arquitetura e guia de AWS
```

---

## Vocabulário

| Termo | O que significa aqui |
| --- | --- |
| **Fila (SQS)** | Caixa de mensagens entre dois programas. Um deixa, o outro pega quando puder |
| **DLQ** | Fila das mensagens que falharam várias vezes. Evita que uma mensagem ruim trave as outras |
| **Outbox** | Tabela onde a API anota as mensagens a enviar, na mesma transação do contrato |
| **Idempotente** | Pode ser repetido sem causar um efeito novo. Repetir a cobrança não cobra duas vezes |
| **Saga** | Processo que passa por vários serviços, cada um com a sua transação, em vez de uma transação única |
| **Máquina de estados** | Lista de estados do contrato e de quais mudanças são permitidas |
| **Trava otimista** | Não bloqueia ninguém; só confere, na hora de gravar, se outra pessoa mudou antes |
| **Worker** | Programa que trabalha em segundo plano, sem atender o navegador |
| **SSR** | A página é montada no servidor e chega pronta ao navegador |
| **Hidratação** | Momento em que o React assume a página que veio pronta do servidor |

---

## Uma contratação, passo a passo

Vale ler com os arquivos abertos ao lado.

### 1. O cliente solicita

O formulário gera uma **chave de idempotência** e envia `POST /api/contracts`. Se a internet cair e a pessoa clicar de novo, a chave é a mesma e a API devolve o contrato já criado, em vez de criar outro.

A API copia o título e o preço para o contrato. Se o prestador mudar o preço amanhã, o combinado não muda.

📄 [request-form.tsx](apps/web/src/app/servicos/%5Bid%5D/request-form.tsx) → `requestContract` em [contracts.ts](apps/core/src/modules/contracts.ts)

### 2. O prestador aceita

A tela envia a ação e a **versão** do contrato que estava sendo mostrada. Se o cliente cancelou enquanto isso, a versão não bate, e a API responde 409 em vez de aceitar algo que já mudou.

Se tudo estiver certo, uma única transação grava três coisas:

- o contrato passa para `PAYMENT_PENDING`;
- uma linha entra no histórico;
- uma mensagem `payment.requested` entra no outbox.

Ou as três são gravadas, ou nenhuma é.

📄 `transition` em [contracts.ts](apps/core/src/modules/contracts.ts)

### 3. O worker envia a mensagem

A cada meio segundo, o worker procura mensagens pendentes no outbox, manda para a fila `payment-requests` e marca como enviadas.

📄 [outbox.ts](apps/core/src/outbox.ts)

### 4. Pagamentos cobra

O serviço registra no DynamoDB que começou (`PROCESSING`), chama o gateway, grava o resultado e publica `payment.result` na fila de volta. Se receber a mesma mensagem de novo, encontra o registro e não cobra outra vez.

📄 [handler.ts](apps/payments/src/handler.ts) → [process-payment.ts](apps/payments/src/process-payment.ts)

### 5. O worker aplica o resultado

O contrato vai para `ACTIVE` ou `PAYMENT_FAILED`. Resultado repetido ou de uma tentativa antiga é ignorado.

📄 `applyPaymentResult` em [contracts.ts](apps/core/src/modules/contracts.ts)

### 6. A tela se atualiza

Enquanto o pagamento está pendente, a página consulta o servidor a cada 1,5 segundo. Quando o estado muda, para de consultar e mostra os botões certos.

📄 [contract-actions.tsx](apps/web/src/app/contratos/%5Bid%5D/contract-actions.tsx)

---

## Como cada parte funciona

### API (`apps/core`)

| Arquivo | Função |
| --- | --- |
| [server.ts](apps/core/src/server.ts) | Ponto de partida: lê a configuração, abre a porta e encerra sem cortar requisições |
| [app.ts](apps/core/src/app.ts) | Rotas, sessão, limite de tentativas e tratamento de erros |
| [config.ts](apps/core/src/config.ts) | Confere as variáveis de ambiente ao iniciar |
| [db.ts](apps/core/src/db.ts) | Conexão com o PostgreSQL e os tipos das tabelas |
| [migrations.ts](apps/core/src/migrations.ts) | Criação das tabelas, em SQL |
| [errors.ts](apps/core/src/errors.ts) | Erros esperados, como "não encontrado" |
| [modules/identity.ts](apps/core/src/modules/identity.ts) | Cadastro, senha e token de sessão |
| [modules/catalog.ts](apps/core/src/modules/catalog.ts) | Serviços: busca, paginação e publicação |
| [modules/contract-rules.ts](apps/core/src/modules/contract-rules.ts) | As regras do contrato, sem banco nem HTTP |
| [modules/contracts.ts](apps/core/src/modules/contracts.ts) | Grava contratos aplicando as regras |

**Toda rota segue o mesmo caminho:** confere a sessão → valida os dados com Zod → chama o módulo → responde. Se algo falha, o módulo lança um `AppError`, e um único lugar o transforma em resposta HTTP.

**As regras do contrato** ficam em uma tabela. Para saber o que pode acontecer, basta lê-la:

```mermaid
stateDiagram-v2
  [*] --> REQUESTED
  REQUESTED --> PAYMENT_PENDING: prestador aceita
  REQUESTED --> REJECTED: prestador recusa
  REQUESTED --> CANCELLED: cliente cancela
  PAYMENT_PENDING --> ACTIVE: pagamento aprovado
  PAYMENT_PENDING --> PAYMENT_FAILED: pagamento recusado
  PAYMENT_FAILED --> PAYMENT_PENDING: cliente tenta de novo
  PAYMENT_FAILED --> CANCELLED: cliente cancela
  ACTIVE --> COMPLETED: cliente confirma
```

A API devolve `availableActions` junto com o contrato. A tela só desenha um botão para cada ação da lista, sem conhecer as regras.

### Worker (`apps/core/src/worker.ts`)

O [worker.ts](apps/core/src/worker.ts) não atende ninguém: ele repete três tarefas ao mesmo tempo, para sempre.

| Tarefa | O que faz | Ritmo |
| --- | --- | --- |
| `outbox` | Envia para o SQS as mensagens que a API anotou | De imediato se houver mais; senão, a cada 500 ms |
| `payment-results` | Recebe os resultados e atualiza os contratos | Contínuo; a fila segura a resposta por até 20 s à espera de mensagem |
| `housekeeping` | Registra o atraso do outbox e apaga mensagens enviadas há mais de 7 dias | A cada minuto |

Três pontos para entender o código:

- **`loop(nome, passo)`** executa o passo e descansa pelo tempo que ele devolver. Se der erro, registra no log e tenta de novo em 5 segundos: banco fora do ar não mata o worker.
- **`Promise.all`** roda as três tarefas juntas. Elas passam quase todo o tempo esperando banco ou rede, então um único processo dá conta.
- **`AbortController`** serve para parar. Quando o sistema pede o encerramento (`SIGTERM`), as esperas são interrompidas, os laços terminam e a conexão com o banco é fechada.

### Pagamentos (`apps/payments`)

| Arquivo | Função |
| --- | --- |
| [handler.ts](apps/payments/src/handler.ts) | Entrada da Lambda: recebe até 10 mensagens e informa quais falharam |
| [process-payment.ts](apps/payments/src/process-payment.ts) | O passo a passo da cobrança |
| [store.ts](apps/payments/src/store.ts) | Grava no DynamoDB, só se ninguém gravou antes |
| [gateway.ts](apps/payments/src/gateway.ts) | Gateway simulado. Valor terminado em 13 centavos é recusado na primeira tentativa |
| [local.ts](apps/payments/src/local.ts) | Só na sua máquina: lê a fila e chama o handler, como a AWS faria |

Cada cobrança tem a identificação `contrato#tentativa`. É ela que impede a cobrança dupla: a mesma tentativa nunca é cobrada de novo, e uma tentativa nova é outra cobrança.

### Web (`apps/web`)

| Endereço | Tela |
| --- | --- |
| `/` | Catálogo, com busca e categorias |
| `/servicos/[id]` | Detalhe do serviço e formulário de contratação |
| `/entrar` | Entrar ou criar conta |
| `/contratos` | Contratos do cliente ou pedidos do prestador |
| `/contratos/[id]` | Estado, ações e histórico |
| `/meus-servicos` | O prestador publica e pausa serviços |

Há dois tipos de componente:

- **De servidor** (`page.tsx`): busca os dados e monta a página. Não envia JavaScript próprio ao navegador.
- **De cliente** (começa com `'use client'`): formulários e botões, que precisam reagir ao usuário.

| Arquivo | Função |
| --- | --- |
| [lib/api.ts](apps/web/src/lib/api.ts) | **Leitura**, feita no servidor, repassando o cookie da sessão |
| [lib/client.ts](apps/web/src/lib/client.ts) | **Escrita**, feita pelo navegador |
| [lib/use-submit.ts](apps/web/src/lib/use-submit.ts) | Controla "enviando", erro e botão desabilitado |
| [lib/labels.ts](apps/web/src/lib/labels.ts) | Textos de cada estado e ação |
| [theme/theme.ts](apps/web/src/theme/theme.ts) | Cores, fonte e formas do MUI, nos temas claro e escuro |
| [components](apps/web/src/components) | Peças reutilizadas: cabeçalho, cards, selo de estado |

**O visual usa MUI.** As telas pedem cores pelo nome (`primary.main`), e o tema decide o valor. Para mudar a identidade do site, basta editar `theme.ts`. O porquê do MUI e o seu custo estão na [decisão 12](docs/DECISOES.md#12-mui-para-a-interface).

Depois de cada escrita, `router.refresh()` pede a página de novo ao servidor. Por isso não há Redux nem cache no navegador para manter sincronizado.

### Pacotes compartilhados (`packages`)

**`shared`** é o contrato entre os programas:

- [api.ts](packages/shared/src/api.ts): o que a API aceita e devolve
- [events.ts](packages/shared/src/events.ts): formato das mensagens das filas
- [ids.ts](packages/shared/src/ids.ts): identificadores em ordem de criação
- [money.ts](packages/shared/src/money.ts): dinheiro em centavos, formatado só na exibição

Se um campo muda aqui, o TypeScript aponta todos os lugares que precisam mudar.

**`messaging`** tem duas funções: enviar um lote e consumir um lote. A regra principal é que **uma mensagem só é apagada da fila depois de processada com sucesso**.

### Ambiente local (`scripts`)

| Arquivo | Função |
| --- | --- |
| [dev.mjs](scripts/dev.mjs) | Sobe a infraestrutura, cria as tabelas, insere os dados e inicia os quatro programas |
| [local-cloud.mjs](scripts/local-cloud.mjs) | Inicia PostgreSQL, DynamoDB e SQS locais |
| [sqs-emulator.mjs](scripts/sqs-emulator.mjs) | SQS simplificado, escrito para o projeto |
| [with-local-cloud.mjs](scripts/with-local-cloud.mjs) | Cria um ambiente temporário para os testes e apaga no fim |

O código usa o SDK oficial da AWS e não sabe que fala com um emulador. A diferença está só nas variáveis `AWS_ENDPOINT_URL_SQS` e `AWS_ENDPOINT_URL_DYNAMODB`, que o próprio SDK lê.

### Infraestrutura (`infra`)

Mostra como o sistema rodaria na AWS. O [guia de AWS](docs/AWS.md) explica cada serviço, quando usar e por que foi escolhido. **Não execute `terraform apply`: criaria recursos pagos.**

| Arquivo | Conteúdo |
| --- | --- |
| [main.tf](infra/main.tf) | Rede e regras de acesso |
| [data.tf](infra/data.tf) | PostgreSQL (Aurora), DynamoDB e filas |
| [compute.tf](infra/compute.tf) | Balanceador, ECS e Lambda |
| [iam.tf](infra/iam.tf) | Permissões: cada programa só acessa o que usa |
| [alarms.tf](infra/alarms.tf) | Alarmes do CloudWatch |

---

## O banco de dados

**PostgreSQL**, usado pela API e pelo worker:

| Tabela | Guarda | Detalhe importante |
| --- | --- | --- |
| `users` | Clientes e prestadores | Só o hash da senha, nunca a senha |
| `services` | Catálogo | `active` pausa sem apagar |
| `contracts` | Contratos | `version` para a trava otimista; `UNIQUE (client_id, idempotency_key)` contra duplicação |
| `contract_events` | Histórico | Só recebe linhas novas; nada é alterado |
| `outbox` | Mensagens a enviar | `published_at` vazio significa pendente |

**DynamoDB**, usado só por pagamentos: uma tabela `payments`, com a chave `paymentId` (`contrato#tentativa`).

Um serviço nunca lê o banco do outro. Eles só trocam mensagens:

```json
{
  "type": "payment.requested",
  "id": "01a2…",
  "correlationId": "7c1e…",
  "occurredAt": "2026-12-19T20:33:00.000Z",
  "data": { "contractId": "01a2…", "attempt": 1, "amountCents": 16013 }
}
```

O `correlationId` nasce na requisição do navegador e aparece em todas as mensagens, nos logs e no histórico. Procurando por ele, dá para seguir uma cobrança inteira.

---

## Rotas da API

| Método e rota | Quem pode | O que faz |
| --- | --- | --- |
| `POST /api/auth/register` | todos | Cria a conta e já entra |
| `POST /api/auth/login` | todos | Entra (até 20 tentativas por minuto) |
| `POST /api/auth/logout` | todos | Sai |
| `GET /api/auth/me` | com sessão | Quem sou eu |
| `GET /api/services` | todos | Lista; aceita `q`, `category`, `cursor` e `limit` |
| `GET /api/services/:id` | todos | Detalhe |
| `GET /api/services/mine` | prestador | Os meus, incluindo pausados |
| `POST /api/services` | prestador | Publica |
| `PATCH /api/services/:id` | dono | Pausa ou reativa |
| `GET /api/contracts` | com sessão | Meus contratos |
| `GET /api/contracts/:id` | as duas partes | Detalhe e histórico |
| `POST /api/contracts` | cliente | Solicita; exige o cabeçalho `Idempotency-Key` |
| `POST /api/contracts/:id/transitions` | as duas partes | Executa uma ação; exige `expectedVersion` |
| `GET /api/health` | todos | Diz que está no ar |

Todo erro tem o mesmo formato. O `code` é para o programa, e a `message`, para a pessoa:

```json
{ "error": { "code": "STALE_VERSION", "message": "O contrato mudou enquanto você olhava. Confira o estado atual e tente de novo." } }
```

| Código HTTP | Quando |
| --- | --- |
| 400 | Dados inválidos |
| 401 | Sem sessão |
| 403 | Papel errado ou ação que cabe à outra parte |
| 404 | Não existe, ou não é seu |
| 409 | O contrato mudou antes, a ação não cabe no estado atual ou o e-mail já tem conta |
| 422 | Chave de idempotência usada com outro conteúdo |
| 429 | Tentativas demais |

---

## O que acontece quando algo falha

| Falha | Resultado |
| --- | --- |
| O cliente clica duas vezes | Um contrato só |
| Aceitar e cancelar ao mesmo tempo | O primeiro vale; o outro vê o estado novo e uma explicação |
| O worker cai depois de enviar a mensagem | Ela sai de novo; pagamentos reconhece e não cobra outra vez |
| Pagamentos cai depois de cobrar | A fila reentrega; o gateway recebe a mesma chave e devolve a mesma cobrança |
| Pagamentos fica fora do ar | O site continua; o contrato espera em "processando pagamento" |
| Mensagem defeituosa | Vai para a DLQ, e as outras seguem |
| Resultado antigo chega atrasado | Ignorado, porque o número da tentativa não bate |

---

## Testes

| Tipo | Onde | O que prova |
| --- | --- | --- |
| Unitário | [contract-rules.test.ts](apps/core/src/modules/contract-rules.test.ts) | As regras do contrato |
| Integração | [api.test.ts](tests/api.test.ts) | API com PostgreSQL real: duplicação, concorrência e permissão |
| Integração | [process-payment.test.ts](apps/payments/src/process-payment.test.ts) | Cobrança única, mesmo com quedas no meio |
| Saga | [saga.test.ts](tests/saga.test.ts) | Os dois serviços conversando pelas filas |
| E2E | [contracting.spec.ts](e2e/contracting.spec.ts) | O fluxo no navegador, em desktop e celular |

Os nomes dos testes estão em português e servem como lista do que o sistema garante.

---

## Problemas comuns

| Sintoma | O que fazer |
| --- | --- |
| `EADDRINUSE` | Uma porta está ocupada, provavelmente por outro `npm run dev`. Encerre o outro. Portas usadas: 3000, 3001, 8009, 9324 e 54329 (nos testes E2E: 3100, 3101, 8109, 9424 e 54429) |
| Quero recomeçar do zero | Pare tudo e apague a pasta `.local/` |
| O Postgres não inicia no Windows | Não use o terminal como administrador: o PostgreSQL se recusa a rodar assim |
| "Muitas tentativas" ao entrar | Espere um minuto |
| `npm run e2e` não encontra o navegador | Instale o Google Chrome |

---

## Por onde estudar

1. [contract-rules.ts](apps/core/src/modules/contract-rules.ts): curto, e define o que o sistema faz.
2. [contracts.ts](apps/core/src/modules/contracts.ts): idempotência, trava otimista e outbox. É o coração do projeto.
3. [outbox.ts](apps/core/src/outbox.ts) e [worker.ts](apps/core/src/worker.ts): como a mensagem sai do banco.
4. [process-payment.ts](apps/payments/src/process-payment.ts): como não cobrar duas vezes.
5. [saga.test.ts](tests/saga.test.ts): tudo funcionando junto.
6. [docs/DECISOES.md](docs/DECISOES.md): os porquês e as perguntas de entrevista.
7. [docs/AWS.md](docs/AWS.md): Lambda, SQS, ECS, DynamoDB e os outros serviços.

**Exercício:** apague a linha `.where('version', '=', contract.version)` em `contracts.ts` e rode `npm test` algumas vezes. Veja qual teste quebra e explique por quê. Depois, desfaça.

## Limites do projeto

Estorno, conciliação, repasse ao prestador, notificações e deploy automático não existem. O Terraform foi validado, mas nunca aplicado; o `Dockerfile` nunca foi construído. A lista completa está em [DECISOES.md](docs/DECISOES.md#o-que-ficou-de-fora).
