# Decisões de arquitetura

Cada decisão traz o problema, a escolha, o que foi descartado, o preço pago e **quando mudar de ideia**. Para entender cada serviço da AWS, veja o [guia de AWS](AWS.md).

"Quando mudar de ideia" é a parte mais importante: uma arquitetura serve a um contexto, e o contexto muda.

1. [Dois serviços de backend, não dez](#1-dois-serviços-de-backend-não-dez)
2. [ECS para a API, Lambda para pagamentos](#2-ecs-para-a-api-lambda-para-pagamentos)
3. [PostgreSQL e DynamoDB, cada um no seu lugar](#3-postgresql-e-dynamodb-cada-um-no-seu-lugar)
4. [Outbox: não perder a cobrança](#4-outbox-não-perder-a-cobrança)
5. [Idempotência: não cobrar duas vezes](#5-idempotência-não-cobrar-duas-vezes)
6. [Máquina de estados e trava otimista](#6-máquina-de-estados-e-trava-otimista)
7. [SQS direto, sem SNS nem EventBridge](#7-sqs-direto-sem-sns-nem-eventbridge)
8. [Next.js com renderização no servidor](#8-nextjs-com-renderização-no-servidor)
9. [Sessão em cookie com JWT](#9-sessão-em-cookie-com-jwt)
10. [Testes contra banco de verdade](#10-testes-contra-banco-de-verdade)
11. [Ambiente local sem Docker](#11-ambiente-local-sem-docker)
12. [MUI para a interface](#12-mui-para-a-interface)

No fim: [escolhas menores](#escolhas-menores), [o que ficou de fora](#o-que-ficou-de-fora), [a vaga e o código](#a-vaga-e-o-código) e [perguntas de entrevista](#perguntas-de-entrevista).

## O caminho de uma contratação

```mermaid
sequenceDiagram
  actor C as Cliente
  actor P as Prestador
  participant A as API
  participant DB as PostgreSQL
  participant W as Worker
  participant L as Pagamentos
  C->>A: solicita (com Idempotency-Key)
  A->>DB: contrato REQUESTED
  P->>A: aceita (com a versão que está vendo)
  A->>DB: PAYMENT_PENDING + mensagem no outbox, na mesma transação
  W->>DB: lê o outbox
  W->>L: payment.requested (SQS)
  L->>L: cobra e grava no DynamoDB
  L->>W: payment.result (SQS)
  W->>DB: ACTIVE ou PAYMENT_FAILED
```

Isto é uma **saga coreografada**: não existe transação única entre os dois bancos. Cada serviço faz a sua parte e avisa o outro. Se o pagamento falha, o contrato vai para `PAYMENT_FAILED`, de onde o cliente tenta de novo ou cancela.

---

## 1. Dois serviços de backend, não dez

**Problema.** A vaga pede microsserviços. O risco é criar um para cada tabela e terminar com um monólito distribuído: todas as dores da rede e nenhuma autonomia.

**Escolha.** Um núcleo modular, com identidade, catálogo e contratos, mais um serviço separado de pagamentos.

**Por que pagamentos saiu.** Ele tem motivos concretos para viver sozinho:

- depende de um terceiro lento, que cai sem avisar e não pode derrubar o resto;
- tem requisitos de segurança próprios, e separar reduz a área auditada;
- a carga vem em picos e tolera atraso.

**Por que catálogo e contratos ficaram juntos.** Solicitar um contrato lê o serviço e copia o preço na mesma transação. Em serviços separados, isso viraria chamada de rede, tratamento de falha e consistência eventual, sem nenhum ganho.

**Preço.** Um deploy do núcleo leva os três módulos juntos, e só a disciplina impede que um módulo acesse a tabela do outro.

**Quando mudar.** Quando times diferentes travarem um ao outro no deploy, ou quando um módulo tiver carga muito diferente. O catálogo, quase só leitura, seria o primeiro candidato.

## 2. ECS para a API, Lambda para pagamentos

| | API e worker (ECS) | Pagamentos (Lambda) |
| --- | --- | --- |
| Carga | constante | em picos |
| Latência | o usuário espera | ninguém espera |
| Conexão com o banco | pool reaproveitado | DynamoDB, via HTTP |
| Parado | paga do mesmo jeito | não paga |

**O detalhe que decide.** O PostgreSQL aceita um número limitado de conexões. Com Lambda, cada execução simultânea abre a sua, e um pico esgota o banco. Daria para usar o RDS Proxy, mas seria mais uma peça paga para contornar uma escolha inadequada.

**API e worker são processos separados com o mesmo código.** Assim, uma fila acumulada não disputa CPU com as requisições, e cada um escala sozinho.

**Preço.** Dois modelos de deploy e de log para manter.

**Quando mudar.** Com tráfego baixo e irregular, a API em Lambda sairia mais barata. Com pagamentos em volume alto e constante, ECS passaria a custar menos.

## 3. PostgreSQL e DynamoDB, cada um no seu lugar

**PostgreSQL** guarda contratos porque o caso exige transação em várias tabelas (contrato + histórico + outbox), restrições que o próprio banco garante e consultas variadas: por cliente, por prestador, por categoria.

**DynamoDB** guarda pagamentos porque o acesso é sempre por chave (`contrato#tentativa`) e a escrita condicional resolve a idempotência em uma única operação.

**Preço.** Dois bancos para operar. No DynamoDB, uma pergunta nova ("pagamentos recusados esta semana") exige criar um índice ou exportar os dados.

**A crítica honesta.** Uma tabela no PostgreSQL também resolveria pagamentos. O DynamoDB se justifica aqui porque a Lambda não disputa conexões do banco e porque o serviço fica dono dos próprios dados. Em um time pequeno, sem a Lambda, eu começaria só com PostgreSQL.

## 4. Outbox: não perder a cobrança

**Problema.** Ao aceitar, é preciso gravar no banco **e** avisar o serviço de pagamentos. São dois sistemas e não há transação que cubra os dois:

- grava e depois envia: se o processo morrer no meio, o contrato fica aceito e nunca é cobrado;
- envia e depois grava: se a gravação falhar, o cliente é cobrado por um contrato que não foi aceito.

**Escolha.** A mensagem é gravada em uma tabela `outbox`, na **mesma transação** do contrato. O worker lê a tabela e envia para o SQS. Ver [outbox.ts](../apps/core/src/outbox.ts).

**Detalhes que importam**

- `FOR UPDATE SKIP LOCKED` permite vários workers sem que dois peguem a mesma linha.
- O índice é parcial (`WHERE published_at IS NULL`), então a busca continua rápida com milhões de mensagens já enviadas.
- O envio acontece com a transação aberta. Normalmente é um erro, mas aqui são no máximo 10 linhas que ninguém mais disputa.

**Preço.** Até meio segundo de atraso, uma consulta constante ao banco e **mensagens que podem sair repetidas** (se o worker morrer entre enviar e marcar). Por isso existe a decisão 5.

**Descartado.** Ler o log do banco com Debezium/CDC: mais rápido e sem consulta constante, mas exige Kafka ou equivalente. Passa a valer com muitos eventos por segundo.

## 5. Idempotência: não cobrar duas vezes

Rede falha, usuário clica de novo e o SQS entrega **pelo menos uma vez**. A repetição é certa, então cada fronteira sabe lidar com ela:

| Onde | O que repete | Como é barrado |
| --- | --- | --- |
| Navegador → API | clique duplo, nova tentativa | `Idempotency-Key` com `UNIQUE` no banco |
| SQS → Pagamentos | mensagem duplicada | escrita condicional no DynamoDB |
| Pagamentos → Gateway | queda depois de cobrar | a mesma chave vai para o gateway |
| SQS → Worker | resultado duplicado ou atrasado | confere o estado e o número da tentativa |

**Por que `UNIQUE` e não um `SELECT` antes.** Duas requisições simultâneas fariam o `SELECT`, não achariam nada e criariam dois contratos. O banco decide de forma atômica. Há um teste com cinco pedidos ao mesmo tempo.

**Por que o número da tentativa.** Sem ele: a tentativa 1 falha, o cliente tenta de novo, e o aviso de falha da tentativa 1 chega repetido. O sistema marcaria a tentativa 2 como recusada, talvez depois de cobrar. Também há teste para isso.

**Por que pagamentos não tem outbox.** Cada passo pode ser repetido sem efeito colateral, e o SQS reentrega até tudo dar certo. O raciocínio completo, queda por queda, está em [process-payment.ts](../apps/payments/src/process-payment.ts).

**Limite.** A garantia depende de o gateway respeitar a chave de idempotência. É preciso confirmar isso, e por quanto tempo a chave vale, antes de integrar um de verdade.

## 6. Máquina de estados e trava otimista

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

**Escolha.** Todas as regras ficam em uma tabela de dados, em [contract-rules.ts](../apps/core/src/modules/contract-rules.ts), e só uma função altera o estado. A API devolve `availableActions`, então a tela não repete regra nenhuma.

**A ausência que é decisão.** Não dá para cancelar durante `PAYMENT_PENDING`. A cobrança pode já estar acontecendo, e o cliente pagaria por um contrato cancelado. Permitir exigiria estorno automático, que é outra saga.

**Duas pessoas ao mesmo tempo.** O prestador aceita enquanto o cliente cancela. Cada ação envia a `version` que a pessoa estava vendo, e o `UPDATE ... WHERE version = ?` deixa passar só a primeira. A outra recebe 409, e a tela mostra o estado novo com a explicação.

**Por que otimista.** Conflito é raro, e não se segura conexão esperando ninguém. A trava pessimista (`SELECT FOR UPDATE`) não resolveria o caso principal, em que a pessoa decide olhando uma tela desatualizada.

**Preço.** Quem perde precisa olhar e decidir de novo. Em um registro muito disputado, como estoque em promoção, isso geraria erro demais, e trava ou fila seriam melhores.

## 7. SQS direto, sem SNS nem EventBridge

**Escolha.** Duas filas, cada uma com um produtor e um consumidor.

**Por quê.** Hoje só pagamentos quer saber do aceite. SNS ou EventBridge servem para distribuir a vários interessados e, com um só, seriam uma peça a mais sem uso.

**Quando mudar.** No segundo interessado, como notificações por e-mail. O outbox passa a publicar em um tópico SNS e cada serviço assina com a sua fila. O formato das mensagens não muda.

**Fila comum, não FIFO.** A ordem não importa, porque estado e tentativa já descartam o que chega atrasado.

**Mensagem com defeito.** Depois de algumas tentativas, vai para a DLQ em vez de travar a fila. Uma mensagem na DLQ significa um contrato parado em "processando pagamento", por isso o alarme dispara com uma só.

## 8. Next.js com renderização no servidor

**Escolha.** As páginas leem dados no servidor. Só o que tem interação, como formulários e botões, vira JavaScript no navegador.

**Por quê.** O catálogo precisa aparecer em buscadores e abrir rápido em celular modesto. Também não é preciso uma biblioteca de cache no cliente: depois de uma ação, `router.refresh()` busca a página de novo.

**Filtros na URL.** A busca pode ser compartilhada, o botão voltar funciona e ela roda até sem JavaScript.

**Pagamento pendente.** A página consulta a cada 1,5 segundo, só enquanto estiver nesse estado. WebSocket ou SSE seria imediato, mas exige conexão aberta e um canal entre o worker e a API. Para uma espera de poucos segundos, não compensa.

**Preço.** Um servidor Node a mais para operar, e cada visita consulta a API. O catálogo é o primeiro lugar para pôr cache quando houver volume.

**Microfrontends: não.** Resolvem o problema de vários times publicando partes da mesma tela. Com um time, só trazem dependências duplicadas e integração frágil.

## 9. Sessão em cookie com JWT

**Escolha.** JWT em cookie `httpOnly` e `SameSite=Lax`, com 8 horas de validade.

**Por que não `localStorage`.** Qualquer script injetado na página leria o token. O cookie `httpOnly` fica fora do alcance do JavaScript, e o `SameSite` impede que outro site envie ações em nome do usuário.

**Mesma origem.** Páginas e `/api` saem do mesmo endereço, então não existe configuração de CORS para errar.

**Preço.** Não dá para derrubar uma sessão antes de ela vencer: sair apaga o cookie, mas um token copiado continua válido. Em um produto financeiro real, eu usaria um provedor como o Cognito, com token curto, renovação revogável e segundo fator.

**Contrato alheio responde 404, não 403.** Um 403 confirmaria que aquele contrato existe.

**Limite de tentativas de login.** O contador fica na memória de cada instância da API. Com duas instâncias, o limite efetivo dobra. O próximo passo seria Redis ou AWS WAF.

## 10. Testes contra banco de verdade

| Tipo | O que cobre | Por quê |
| --- | --- | --- |
| Unitário | regras do contrato | é lógica pura, muito rápido de testar |
| Integração | API com PostgreSQL real | concorrência e `UNIQUE` não existem em um mock |
| Saga | os dois serviços conversando pelas filas | é onde os sistemas distribuídos quebram |
| E2E | cinco fluxos no navegador | caros, então só o que não pode parar |

**Sem interface de repositório para o PostgreSQL.** É comum abstrair o banco "para poder trocar". Essa troca quase nunca acontece, e a abstração esconde justamente `SKIP LOCKED` e transações. Interface só existe no gateway de pagamento, onde a segunda implementação é certa.

**Um caso real deste projeto.** Um E2E falhou de forma intermitente. Em vez de repetir até passar, a investigação mostrou um defeito: quem enviava o formulário antes de o JavaScript carregar perdia o pedido. A correção está em [use-submit.ts](../apps/web/src/lib/use-submit.ts).

**Preço.** A suíte leva dezenas de segundos, não milissegundos.

## 11. Ambiente local sem Docker

**Escolha.** `npm run dev` sobe um PostgreSQL real embarcado, um emulador de DynamoDB e um emulador de SQS escrito para o projeto, com visibilidade, espera longa e DLQ.

**Por quê.** O código usa o SDK oficial da AWS e não sabe que está falando com um emulador: só muda a variável `AWS_ENDPOINT_URL_SQS`, que o próprio SDK lê. Não há `if (local)` em lugar nenhum.

**Preço.** O emulador cobre só o que o projeto usa. Permissões, cotas e latência real não aparecem aqui. Em um produto, um ambiente de homologação na AWS seria obrigatório antes de publicar.

## 12. MUI para a interface

**Escolha.** Componentes do MUI, com um tema próprio em [theme.ts](../apps/web/src/theme/theme.ts). A primeira versão usava só CSS.

**Por quê.** Diálogo, menu, seletor e campo de formulário parecem simples, mas exigem cuidado com foco, teclado e leitor de tela. O MUI já resolve isso, e o tempo vai para o produto.

**O preço, medido.** O JavaScript baixado na página inicial foi de **140 KB para 234 KB** (comprimido, primeira visita, build de produção). É um aumento de 67%, sentido em celular lento. Só foi aceito porque as páginas continuam chegando prontas do servidor: dá para ler e buscar antes de o JavaScript terminar.

**Como o custo foi contido**

- As páginas seguem como componentes de servidor. Só formulários, menus e botões de ação têm código próprio no navegador.
- Cada componente é importado pelo próprio caminho (`@mui/material/Button`).
- A fonte sai do próprio site, sem depender de outro servidor.

**Tema escuro com variáveis CSS.** O servidor não sabe qual tema a pessoa usa. Com variáveis, o HTML é o mesmo para os dois, e um script mínimo escolhe antes da primeira pintura, sem clarão branco.

**Descartado.** Tailwind com componentes sem estilo (como Radix) gera menos JavaScript, mas pede mais trabalho de design. Seria a minha escolha para uma página pública em que cada KB conta.

**Quando mudar.** Se o catálogo depender muito de busca orgânica e a medição mostrar lentidão em celular, essa página pode voltar a CSS puro, mantendo o MUI na área logada.

---

## Escolhas menores

- **Dinheiro em centavos inteiros.** Em ponto flutuante, `19.99 * 100` dá `1998.9999999999998`.
- **Preço e título copiados no contrato.** Mudar o anúncio não pode mudar o que já foi combinado.
- **UUIDv7.** Ordena por data de criação. Serve de cursor para a paginação e não fragmenta o índice como um UUID aleatório.
- **Paginação por cursor.** `OFFSET` lê e descarta as linhas anteriores e repete itens quando algo novo entra.
- **Busca com `ILIKE`.** Simples, mas percorre a tabela. Serve para milhares de serviços; depois, `pg_trgm` ou busca textual do PostgreSQL.
- **Fastify, não NestJS.** São poucas rotas e nenhuma precisa de injeção de dependência. Com vários times, a estrutura imposta pelo Nest passaria a ajudar.
- **Kysely, não um ORM completo.** Tipa as consultas sem esconder o SQL, que aqui é parte da solução.
- **Migração fora do início da API.** Várias instâncias subindo juntas não devem disputar a mesma migração.
- **`/api/health` não consulta o banco.** Se consultasse, um banco lento faria o balanceador derrubar instâncias saudáveis e piorar a queda.
- **`correlationId` único.** Nasce na requisição e acompanha mensagens, logs e histórico. Com ele, uma busca no log conta a história inteira de uma cobrança.

## O que ficou de fora

Nada disto está implementado:

- **Estorno e disputa.** Depois de pago, só existe concluir. Seria o próximo passo de um produto real.
- **Conciliação.** Um processo diário que compara os pagamentos com o gateway e acha contratos parados. Hoje só o alarme da DLQ avisa.
- **Repasse ao prestador e notificações.**
- **Publicação automática (CD).** O CI roda, mas não há deploy, porque não há ambiente.
- **Rastreamento distribuído** com OpenTelemetry. O `correlationId` nos logs cobre o básico.
- **LGPD.** Exportação e exclusão de dados pessoais.

O Terraform passa em `terraform validate`, que confere a sintaxe e os tipos, mas **nunca foi aplicado**. O `Dockerfile` **não foi construído**. O CI roda no GitHub a cada push na `main` e em pull requests.

## A vaga e o código

| Requisito | Onde ver |
| --- | --- |
| React e TypeScript | [apps/web](../apps/web/src), modo estrito com `noUncheckedIndexedAccess` |
| Node.js, Promises, async/await | [worker.ts](../apps/core/src/worker.ts): laços simultâneos, cancelamento e encerramento limpo |
| Lambda e SQS | [handler.ts](../apps/payments/src/handler.ts): falha parcial de lote |
| ECS e CloudWatch | [compute.tf](../infra/compute.tf) e [alarms.tf](../infra/alarms.tf), só como estudo |
| Microsserviços | [saga.test.ts](../tests/saga.test.ts) mostra os dois conversando |
| PostgreSQL | [migrations.ts](../apps/core/src/migrations.ts) e [contracts.ts](../apps/core/src/modules/contracts.ts) |
| DynamoDB | [store.ts](../apps/payments/src/store.ts): escrita condicional |
| Jest e Playwright | [tests](../tests) e [e2e](../e2e) |
| Next.js com SSR | [apps/web/src/app](../apps/web/src/app) |
| Terraform e CI | [infra](../infra) e [ci.yml](../.github/workflows/ci.yml) |

## Perguntas de entrevista

Tente responder antes de abrir.

<details>
<summary>O worker morre logo depois de enviar a mensagem para o SQS. O que acontece?</summary>

A transação não foi confirmada, então a mensagem continua pendente e sai de novo. Pagamentos recebe duas vezes, encontra o registro no DynamoDB e só republica o resultado. O cliente é cobrado uma vez.
</details>

<details>
<summary>Dá para garantir entrega exatamente uma vez?</summary>

Entre sistemas diferentes, não na entrega. O que se garante é o **efeito** único: entrega pelo menos uma vez somada a um consumidor idempotente.
</details>

<details>
<summary>O gateway fica fora do ar por uma hora. O que o usuário vê?</summary>

O contrato fica em "processando pagamento". As mensagens são tentadas de novo até o limite e vão para a DLQ, e o alarme dispara. Quando o gateway volta, alguém devolve as mensagens da DLQ para a fila, sem risco de cobrança dupla. O ponto fraco é que essa volta é manual. A melhoria seria um disjuntor (circuit breaker) e espera crescente entre as tentativas.
</details>

<details>
<summary>O que quebra primeiro se o tráfego crescer 100 vezes?</summary>

A busca com `ILIKE` e a página de catálogo, que consultam o banco a cada visita. Primeiro, cache curto no catálogo; depois, índice de busca textual e réplica de leitura. Antes de aumentar as instâncias da API, é preciso conferir a conta de conexões: instâncias × 10 tem que caber no limite do banco.
</details>

<details>
<summary>Por que não um microsserviço de usuários?</summary>

Toda requisição dependeria dele, então a queda dele seria a queda de tudo, sem ganho de autonomia. Se a identidade precisar sair, o caminho melhor é um provedor pronto.
</details>

<details>
<summary>Como mudar o formato de uma mensagem sem parar o sistema?</summary>

Só se acrescenta campo opcional: primeiro publica-se o consumidor que aceita os dois formatos, depois o produtor. Mudança incompatível vira um novo `type`, e os dois convivem até a fila antiga esvaziar.
</details>

<details>
<summary>O que você faria diferente em um time de três pessoas, com prazo de um mês?</summary>

Um único serviço, só com PostgreSQL, usando a própria tabela `outbox` como fila de trabalho. As regras, a idempotência e os testes continuariam iguais. A separação de pagamentos viria quando doesse.
</details>
