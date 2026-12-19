# Guia de AWS do projeto

Para cada serviço da AWS: **o que é**, **quando usar**, **quando não usar** e **por que está (ou não está) aqui**.

> **Nada aqui está publicado.** SQS e DynamoDB são emulados na sua máquina. ECS, Lambda, Aurora e o resto existem só como Terraform de estudo, em [infra](../infra), validado e nunca aplicado. Em uma entrevista, diga isso com clareza: você conhece o desenho e o código, e ainda não operou este sistema em produção.

**Índice**

- [O mapa](#o-mapa)
- [Onde rodar o código](#onde-rodar-o-código): [Lambda](#lambda) · [ECS com Fargate](#ecs-com-fargate) · [como escolher](#como-escolher-onde-rodar)
- [Mensagens](#mensagens): [SQS](#sqs) · [SNS](#sns) · [como escolher](#como-escolher-a-mensageria)
- [Dados](#dados): [Aurora e RDS](#aurora-e-rds) · [DynamoDB](#dynamodb) · [como escolher](#como-escolher-o-banco)
- [Rede](#rede): [VPC](#vpc-e-subnets) · [Security group](#security-group) · [Balanceador](#balanceador-de-carga-alb)
- [Segurança](#segurança): [IAM](#iam) · [Secrets Manager](#secrets-manager) · [ACM](#acm)
- [CloudWatch](#cloudwatch)
- [O que não foi usado, e por quê](#o-que-não-foi-usado-e-por-quê)
- [O que custa dinheiro](#o-que-custa-dinheiro)
- [O que falta para produção](#o-que-falta-para-produção)
- [Perguntas de entrevista](#perguntas-de-entrevista)

---

## O mapa

```mermaid
flowchart TB
  U[Navegador] -->|HTTPS| ALB[Balanceador ALB]
  subgraph VPC
    ALB -->|páginas| WEB[ECS: web]
    ALB -->|/api/*| API[ECS: API]
    WEB -.->|pelo endereço público| ALB
    API --> PG[(Aurora PostgreSQL)]
    WK[ECS: worker] --> PG
  end
  WK -->|payment-requests| Q1[[SQS]]
  Q1 --> L[Lambda: pagamentos]
  L --> D[(DynamoDB)]
  L -->|payment-results| Q2[[SQS]]
  Q2 --> WK
  Q1 -.->|após 5 falhas| DLQ1[[DLQ]]
  Q2 -.->|após 5 falhas| DLQ2[[DLQ]]
  DLQ1 & DLQ2 -.-> CW[Alarmes no CloudWatch]
```

| Necessidade | Serviço | Na sua máquina |
| --- | --- | --- |
| Rodar API, worker e telas | ECS com Fargate | processos Node |
| Rodar a cobrança | Lambda | [local.ts](../apps/payments/src/local.ts) chama o mesmo handler |
| Trocar mensagens | SQS | [sqs-emulator.mjs](../scripts/sqs-emulator.mjs) |
| Guardar contratos | Aurora PostgreSQL | PostgreSQL real, embarcado |
| Guardar pagamentos | DynamoDB | dynalite, um emulador |
| Receber o tráfego | ALB | `rewrites` em [next.config.ts](../apps/web/next.config.ts) |
| Guardar senhas | Secrets Manager | variáveis em [local-cloud.mjs](../scripts/local-cloud.mjs) |
| Ver logs e alarmes | CloudWatch | o terminal; não há alarmes |

---

# Onde rodar o código

## Lambda

**O que é.** Você entrega uma função e a AWS a executa quando algo acontece: uma mensagem na fila, uma requisição, um horário. Não há servidor para manter, e sem uso não há cobrança de execução.

**Como pensar.** Um táxi: paga pela corrida. Ótimo para usar de vez em quando, caro para rodar o dia inteiro.

**Use quando**

- o trabalho chega em picos ou fica horas parado;
- cada tarefa é curta e independente;
- algo dispara a execução: fila, arquivo enviado ao S3, agendamento.

**Evite quando**

- a tarefa passa de 15 minutos, que é o limite;
- a carga é alta e constante, caso em que um container costuma sair mais barato;
- cada execução abre conexão com um banco relacional, porque um pico esgota as conexões;
- a latência precisa ser sempre baixa. A primeira execução de cada ambiente demora mais: é o *cold start*.

**Por que aqui.** A cobrança tem o perfil ideal: chega em rajadas, é curta, ninguém espera por ela na tela e o disparo vem de uma fila. Ela grava no DynamoDB, que é acessado por HTTP e não tem o problema das conexões.

**No código**

| Detalhe | Onde | Por quê |
| --- | --- | --- |
| Clientes criados fora da função | [handler.ts](../apps/payments/src/handler.ts) | São reaproveitados entre execuções |
| `batchItemFailures` | [handler.ts](../apps/payments/src/handler.ts) | Se 1 de 10 mensagens falhar, só ela volta para a fila |
| `ReportBatchItemFailures` | [compute.tf](../infra/compute.tf) | Sem isto, a AWS ignora o `batchItemFailures` e considera o lote inteiro processado |
| `maximum_concurrency = 10` | [compute.tf](../infra/compute.tf) | Um pico não derruba o gateway de pagamento |

> **Armadilha clássica:** devolver `batchItemFailures` no código e esquecer a configuração. As mensagens que falharam são apagadas, e ninguém fica sabendo.

## ECS com Fargate

**O que é.** O ECS mantém containers rodando: se um cai, sobe outro; se a versão nova não fica saudável, pode voltar à anterior. O **Fargate** é o modo em que você não administra as máquinas por baixo.

| Termo | Significado |
| --- | --- |
| **Cluster** | O agrupamento |
| **Task definition** | A receita: imagem, CPU, memória, variáveis |
| **Task** | Um container (ou mais) rodando a partir da receita |
| **Service** | Mantém N tasks vivas e faz a troca de versão |

**Como pensar.** Um carro alugado por mês: paga mesmo parado, mas está sempre pronto e sai mais barato para quem usa todo dia.

**Use quando**

- o programa fica sempre ligado: API, site, consumidor de fila;
- ele mantém estado útil em memória, como um pool de conexões;
- você quer a mesma imagem em qualquer lugar.

**Evite quando**

- o uso é raro, porque paga parado;
- o time já opera Kubernetes, caso em que o EKS aproveita o que existe.

**Por que aqui.** A API responde a pessoas, então não pode ter cold start, e reaproveita um pool de conexões com o PostgreSQL. O worker precisa ficar ligado, lendo o outbox sem parar.

**No código** ([compute.tf](../infra/compute.tf))

- **Três services:** `api` (2 tasks), `web` (2) e `worker` (1). Duas tasks permitem trocar a versão sem sair do ar.
- **Uma imagem, dois comandos:** API e worker são o mesmo código, iniciados com `server.js` ou `worker.js`.
- **`deployment_circuit_breaker`:** a versão que não fica saudável é desfeita sozinha.
- **`SIGTERM`:** o ECS avisa antes de encerrar. [server.ts](../apps/core/src/server.ts) termina as requisições em andamento antes de sair.

## Como escolher onde rodar

| Pergunta | Lambda | ECS |
| --- | --- | --- |
| Fica sempre ligado? | não | **sim** |
| Vem em picos, com folga no meio? | **sim** | não |
| Passa de 15 minutos? | não serve | **sim** |
| Usa banco relacional com muita simultaneidade? | exige RDS Proxy | **sim** |
| Quem cuida da escala? | a AWS, sozinha | você configura |

As outras opções: **EC2** é a máquina inteira, para quem precisa controlar o sistema operacional ou usar hardware específico. **EKS** é Kubernetes gerenciado, que compensa com muitos serviços e um time que já o domina.

---

# Mensagens

## SQS

**O que é.** Uma fila. Um programa deixa a mensagem, outro busca quando puder, e ela fica guardada até ser processada.

**Como pensar.** A fila de pedidos de uma cozinha. O garçom deixa o papel e volta ao salão. Se a cozinha atrasa, os papéis esperam, e nenhum pedido se perde.

**Use quando**

- o trabalho pode ser feito depois;
- quem recebe pode estar fora do ar ou ser mais lento que quem envia;
- **um** tipo de consumidor trata cada mensagem.

**Evite quando**

- o usuário precisa da resposta na hora: use uma chamada direta;
- vários sistemas precisam da mesma mensagem: use SNS ou EventBridge;
- é preciso reler o passado: o SQS apaga o que foi processado. Kinesis ou Kafka guardam o histórico.

**Os conceitos que caem em entrevista**

| Conceito | O que é | Valor aqui |
| --- | --- | --- |
| **Tempo de visibilidade** | Quem recebe a mensagem a "esconde" por um tempo. Se não apagar até lá, ela reaparece | 180 s |
| **Entrega pelo menos uma vez** | A mesma mensagem pode chegar repetida, e o consumidor precisa aguentar | [process-payment.ts](../apps/payments/src/process-payment.ts) |
| **Espera longa** | A consulta aguarda até 20 s por uma mensagem, em vez de voltar vazia | 20 s no [worker.ts](../apps/core/src/worker.ts) |
| **DLQ** | Fila separada para o que falhou muitas vezes | após 5 tentativas |
| **Retenção** | Por quanto tempo a mensagem fica guardada | 14 dias na DLQ, o máximo |

**Por que 180 segundos.** A Lambda pode levar até 30 segundos, e a AWS recomenda 6 vezes esse valor. Se o tempo fosse menor que a execução, a mensagem reapareceria **enquanto ainda é processada**, e outra Lambda começaria a mesma cobrança.

**Standard ou FIFO.** A fila comum (*standard*) não garante ordem e pode repetir. A FIFO mantém a ordem dentro de um grupo e evita repetições no envio em uma janela de 5 minutos, com menos vazão. Aqui usamos a comum, porque o código já descarta repetição e resultado atrasado.

**Por que aqui.** Se pagamentos cair, os pedidos esperam na fila, e o site continua aceitando contratos. Com uma chamada direta, a queda de um seria a queda do outro.

## SNS

**O que é.** Um alto-falante: uma mensagem publicada chega a todos os inscritos (filas, Lambdas, e-mail).

**Use quando** vários sistemas precisam saber do mesmo fato. O desenho comum é **SNS → várias filas SQS**: cada serviço tem a sua cópia e o seu ritmo.

**Evite quando** só há um interessado, ou se a mensagem não pode se perder e o inscrito não é uma fila.

**Por que aqui.** Só para os alarmes, em [alarms.tf](../infra/alarms.tf). Não é usado entre os serviços porque hoje apenas pagamentos quer saber do aceite. Quando houver um segundo interessado, como envio de e-mail, o outbox passaria a publicar em um tópico.

> O tópico ainda não tem nenhum inscrito. Em produção, o alarme dispararia sem avisar ninguém até cadastrar um e-mail ou um canal.

## Como escolher a mensageria

| Preciso de… | Use |
| --- | --- |
| Um trabalho feito por um consumidor, com repetição em caso de falha | **SQS** |
| O mesmo aviso para vários sistemas | **SNS** → SQS |
| Encaminhar eventos conforme o conteúdo, ou receber eventos de outros serviços | **EventBridge** |
| Fluxo contínuo e alto, que possa ser relido | **Kinesis** ou Kafka (MSK) |
| Coordenar várias etapas com decisões, esperas e compensações | **Step Functions** |

---

# Dados

## Aurora e RDS

**O que é.** O **RDS** é um banco relacional administrado: a AWS cuida de backup, atualização e troca em caso de falha. O **Aurora** é a versão da própria AWS, compatível com PostgreSQL e MySQL, com o armazenamento copiado em três zonas e recuperação mais rápida.

**Use quando**

- os dados se relacionam e precisam mudar juntos, em uma transação;
- as consultas variam: hoje por cliente, amanhã por data;
- o banco deve garantir as regras, com `UNIQUE`, `CHECK` e chave estrangeira.

**Evite quando** o acesso é só por chave em volume enorme, ou quando milhares de Lambdas conectariam ao mesmo tempo.

**RDS ou Aurora.** Para um projeto pequeno e de carga previsível, o RDS comum costuma ser mais barato e suficiente. O Aurora compensa quando a disponibilidade e as réplicas de leitura importam.

**Por que aqui.** Aceitar um contrato grava o contrato, o histórico e o outbox, e as três gravações precisam acontecer juntas. O `UNIQUE` impede contrato duplicado, e a trava otimista depende do `UPDATE` condicional. Ver [contracts.ts](../apps/core/src/modules/contracts.ts).

**No código** ([data.tf](../infra/data.tf))

- **Serverless v2, de 0,5 a 4 ACU:** a capacidade acompanha a carga. Com uso alto e constante, a instância de tamanho fixo sai mais barata.
- **Duas instâncias em zonas diferentes:** uma escreve, e a outra assume se a primeira cair.
- **`deletion_protection`:** um `terraform destroy` distraído não apaga o banco.

## DynamoDB

**O que é.** Um banco de chave e valor. Você pede pela chave e recebe em poucos milissegundos, com mil registros ou um bilhão.

**Como pensar.** Um guarda-volumes: com o número, a entrega é imediata. Perguntar "quais malas são azuis?" obriga a abrir todas.

**Use quando**

- você sabe de antemão como os dados serão buscados, e é pela chave;
- o volume é grande ou muito variável;
- o acesso vem de Lambda, já que não há conexão para esgotar.

**Evite quando**

- as consultas mudam com frequência ou cruzam tabelas;
- o negócio pede relatórios direto do banco;
- cada registro passa de 400 KB, que é o limite.

**Por que aqui.** Um pagamento é sempre buscado por `contrato#tentativa`. E a **escrita condicional** resolve a cobrança única em uma operação:

```ts
ConditionExpression: 'attribute_not_exists(paymentId)'
```

Isso significa "grave só se ainda não existir". Se duas Lambdas tentarem ao mesmo tempo, apenas uma consegue, e o próprio banco garante. Ver [store.ts](../apps/payments/src/store.ts).

**Dois detalhes**

- **`ConsistentRead: true`:** por padrão, a leitura pode vir levemente desatualizada. Ao decidir se algo já foi cobrado, isso é inaceitável.
- **`PAY_PER_REQUEST`:** paga por operação, bom para carga imprevisível. Com carga estável, a capacidade reservada custa menos.

## Como escolher o banco

| Pergunta | Aurora/RDS | DynamoDB |
| --- | --- | --- |
| Várias tabelas mudam juntas? | **sim, é natural** | possível, com limites |
| Consultas variadas? | **sim** | cada uma pode exigir um índice |
| Acesso só por chave? | funciona | **ideal** |
| Muitas Lambdas simultâneas? | exige RDS Proxy | **sim** |

**Na dúvida, comece pelo PostgreSQL.** Ele atende bem a maioria dos sistemas, e é mais fácil descobrir novas consultas nele do que no DynamoDB.

---

# Rede

## VPC e subnets

**O que é.** A **VPC** é a sua rede privada dentro da AWS. As **subnets** são divisões dela, cada uma em uma zona de disponibilidade (um conjunto de data centers isolado dos outros).

- **Subnet pública:** tem rota para a internet.
- **Subnet privada:** não tem, e não é alcançável de fora.

**Por que aqui.** Em [main.tf](../infra/main.tf), o banco fica em subnets sem rota para a internet. São duas zonas para sobreviver à queda de uma.

**A troca que fizemos.** As tasks ficam em subnets **públicas**, protegidas por um security group que só aceita o balanceador. O mais comum é deixá-las em subnets privadas, mas então elas precisam de um **NAT Gateway** para alcançar a internet, cobrado por hora e por volume de dados. Para um ambiente pequeno, ele pesaria demais na conta. Em uma fintech real, eu pagaria por ele ou usaria VPC endpoints: uma regra errada no security group não deixaria nada exposto.

**A Lambda fica fora da VPC** porque só conversa com SQS e DynamoDB, que não estão nela.

## Security group

**O que é.** Um firewall em volta de cada recurso: diz quem pode entrar, e por qual porta.

**Por que aqui.** Eles formam uma corrente, e cada elo só aceita o anterior:

```
internet → ALB (443) → tasks (3000 e 3001) → banco (5432)
```

A regra aponta para **outro security group**, não para um IP. As tasks trocam de IP a cada deploy, e a regra continua valendo.

## Balanceador de carga (ALB)

**O que é.** A porta de entrada. Distribui as requisições entre as tasks, tira da roda as que não respondem e cuida do HTTPS.

**Use o ALB** para HTTP, com rotas por caminho ou domínio. **Use o NLB** para TCP/UDP ou latência mínima. **Use o API Gateway** para APIs em Lambda, ou quando precisar de chaves de acesso e cotas por cliente.

**Por que aqui.** O ALB manda `/api/*` para a API e o resto para o Next, no mesmo domínio. Por isso o cookie de sessão funciona sem CORS.

**Health check.** O ALB consulta `/api/health` e `/healthz`. Nenhum dos dois toca no banco, de propósito: se tocassem, um banco lento faria o ALB derrubar tasks saudáveis, e a lentidão viraria queda total.

---

# Segurança

## IAM

**O que é.** Define **quem** pode fazer **o quê** em **qual recurso**.

| Termo | Significado |
| --- | --- |
| **Policy** | A lista de permissões |
| **Role** | Um crachá temporário, que um programa veste para ganhar as permissões |

**Regra de ouro: menor privilégio.** Cada programa recebe só o que usa. Se for invadido, o estrago é limitado.

**Por que aqui.** Em [iam.tf](../infra/iam.tf), cada um tem o seu papel:

| Quem | Pode |
| --- | --- |
| Worker | enviar para `payment-requests` e ler `payment-results` |
| Pagamentos | o inverso, mais ler e gravar na sua tabela e escrever logs |
| API e web | nada: não usam nenhum serviço da AWS no código |
| Papel de execução | baixar a imagem, escrever logs e ler o segredo |

**Pergunta clássica do ECS:** *execution role* é usado pela AWS **para iniciar** o container. *Task role* é usado pelo **seu código** enquanto roda.

**Nunca coloque chave de acesso no código ou em variável de ambiente.** Com roles, o SDK obtém credenciais temporárias sozinho.

## Secrets Manager

**O que é.** Um cofre para senhas e chaves, com criptografia, controle de acesso e rotação.

**Use** para senha de banco e chaves de terceiros. Para configuração comum, o **Parameter Store** atende, e no nível padrão não cobra armazenamento.

**Por que aqui.** Guarda a senha do banco e o segredo que assina as sessões. O ECS lê e injeta ao iniciar a task, então os valores não aparecem na definição dela.

> **Dois cuidados.** A task lê o segredo só ao iniciar: trocou a senha, precisa reiniciar. E o Terraform grava os valores gerados no arquivo de *state*, que por isso precisa ser criptografado e restrito.

## ACM

**O que é.** Emite e renova certificados HTTPS. Os públicos, usados em serviços como o ALB, não têm custo.

**Por que aqui.** O ALB exige um certificado para servir HTTPS, e o cookie de sessão só trafega por conexão segura (`COOKIE_SECURE`).

---

# CloudWatch

**O que é.** O painel do carro: **logs** (o que aconteceu), **métricas** (números ao longo do tempo) e **alarmes** (avisa quando um número sai do normal).

**Por que aqui.** Em [alarms.tf](../infra/alarms.tf) há três tipos de alarme, todos sobre algo que o cliente sente:

| Alarme | Dispara quando | O que significa |
| --- | --- | --- |
| DLQ | há 1 mensagem | um contrato está parado em "processando pagamento" |
| Atraso do outbox | mais de 60 s por 3 minutos | o worker não dá conta, ou morreu |
| Erros da API | mais de 5 respostas 5xx por minuto, por 3 minutos | a API está falhando para os usuários |

**Por que não alarmar CPU alta.** CPU em 90% com tudo funcionando não é problema. Alarme que não exige ação ensina o time a ignorar alarmes.

**Log que vira métrica.** O worker escreve o atraso do outbox no log, e um *metric filter* o transforma em número. O código não precisa chamar o CloudWatch.

**Sem dado também é alarme.** No outbox, `treat_missing_data = "breaching"`: se o worker morrer, o número para de chegar, e o silêncio dispara o aviso.

**Investigando com o `correlationId`.** No CloudWatch Logs Insights, com os grupos de log dos serviços selecionados:

```
fields @timestamp, @log, @message
| filter @message like "cole-o-correlationId-aqui"
| sort @timestamp asc
```

O resultado mostra os registros daquele pagamento nos vários serviços, em ordem.

**Retenção de 30 dias.** O padrão é guardar, e cobrar, para sempre.

---

# O que não foi usado, e por quê

Saber dizer não também mostra experiência.

| Serviço | Para que serve | Por que ficou de fora | Quando entraria |
| --- | --- | --- | --- |
| **API Gateway** | Porta de entrada de APIs, com chaves e cotas | O ALB já resolve, com a API em ECS | API em Lambda ou aberta a parceiros |
| **EventBridge** | Distribui eventos por regras | Há um só consumidor | Vários serviços interessados em fatos diferentes |
| **Step Functions** | Coordena fluxos com várias etapas | A saga tem duas etapas | Estorno, análise e repasse no mesmo fluxo |
| **RDS Proxy** | Compartilha conexões do banco | Nenhuma Lambda acessa o PostgreSQL | Se alguma passar a acessar |
| **S3** | Guarda arquivos | Não há upload | Fotos dos serviços e contratos em PDF |
| **CloudFront** | Entrega conteúdo perto do usuário | Não há volume | Primeiro passo para acelerar o site |
| **Cognito** | Login pronto, com segundo fator | O objetivo era estudar sessão | Em um produto financeiro real |
| **ElastiCache (Redis)** | Cache em memória | Nada precisa dele ainda | Cache do catálogo e limite de login entre instâncias |
| **Amplify** | Publica sites com pouca configuração | O ALB une site e API em um domínio | Time pequeno, com foco no front |
| **EKS** | Kubernetes gerenciado | Complexo demais para três programas | Muitos serviços e time experiente |
| **WAF** | Bloqueia ataques na entrada | É só estudo | Antes de abrir ao público |
| **X-Ray** | Desenha o caminho de cada requisição | O `correlationId` cobre o básico | Com mais serviços na cadeia |

---

# O que custa dinheiro

Os preços mudam e variam por região. Consulte a [calculadora da AWS](https://calculator.aws). O que vale aprender é **como** cada um cobra:

| Serviço | Cobra por | Parado custa? |
| --- | --- | --- |
| Lambda | execução e tempo | não |
| SQS | requisição | quase nada |
| DynamoDB sob demanda | leitura, gravação e armazenamento | só o armazenamento |
| ECS Fargate | CPU e memória por tempo ligado | **sim** |
| Aurora Serverless v2 | capacidade por tempo e armazenamento | **sim**, com mínimo de 0,5 |
| ALB | hora e tráfego | **sim** |
| IPv4 público | hora, por endereço | **sim** |
| Secrets Manager | segredo por mês | **sim**, pouco |
| CloudWatch | volume de log, métricas e alarmes | conforme o uso |

**Se um dia for testar na AWS de verdade:** crie antes um alerta no AWS Budgets e, ao terminar, destrua tudo. O `deletion_protection` do banco e da tabela precisa ser desligado primeiro.

---

# O que falta para produção

O Terraform mostra o desenho, mas não está completo:

- **ECR:** o repositório das imagens não é criado; as imagens entram por variável.
- **Route 53:** o domínio precisa ser apontado para o balanceador.
- **Migração:** falta o passo que roda `migrate.js` antes de cada versão.
- **Escala automática:** a quantidade de tasks é fixa. Faltam regras por CPU ou por requisições.
- **Inscrito no SNS:** sem ele, os alarmes não chegam a ninguém.
- **Redirecionamento** da porta 80 para a 443.
- **Ambientes separados** de homologação e produção, de preferência em contas diferentes.

---

# Perguntas de entrevista

Responda em voz alta antes de abrir.

<details>
<summary>Por que Lambda em um lugar e ECS no outro?</summary>

Pelo perfil de cada carga. A API é constante, atende pessoas e usa um pool de conexões, então fica em ECS. A cobrança vem em picos, é curta e ninguém espera por ela, então fica em Lambda. Se a API fosse Lambda, um pico abriria centenas de conexões e esgotaria o PostgreSQL.
</details>

<details>
<summary>O que é o tempo de visibilidade e o que acontece se for curto demais?</summary>

É o período em que a mensagem fica escondida depois de ser recebida. Se for menor que o processamento, ela reaparece, e outro consumidor começa o mesmo trabalho. Aqui isso não cobraria duas vezes, por causa da idempotência, mas desperdiçaria execuções e levaria mensagens boas à DLQ.
</details>

<details>
<summary>Uma mensagem caiu na DLQ. O que você faz?</summary>

Primeiro, o log, pelo `messageId` ou pelo `correlationId`, para achar a causa. Se foi falha passageira, como gateway fora do ar, devolvo as mensagens à fila com o *redrive*, sem risco de cobrança dupla. Se foi defeito no código, corrijo e publico antes de devolver; senão, elas voltam para a DLQ.
</details>

<details>
<summary>Quanto tempo leva para uma mensagem chegar à DLQ?</summary>

São 5 tentativas com 180 segundos entre elas, cerca de 15 minutos. Se o gateway costuma ficar fora por mais tempo, esse número está baixo: seria preciso aumentar as tentativas ou a espera entre elas.
</details>

<details>
<summary>SQS ou SNS?</summary>

SQS guarda trabalho para um consumidor. SNS avisa vários e não guarda. Para vários consumidores sem perder mensagens, juntam-se os dois: um tópico SNS com uma fila SQS para cada serviço.
</details>

<details>
<summary>Por que não usar só o DynamoDB?</summary>

Contratos mudam junto com o histórico e o outbox, e são consultados por cliente, prestador e categoria. Dá para fazer, porque há transações e índices, mas cada consulta nova exigiria planejar a tabela. O PostgreSQL faz isso naturalmente.
</details>

<details>
<summary>Qual a diferença entre execution role e task role?</summary>

O execution role é usado pelo ECS para iniciar a task: baixar a imagem, ler segredos e enviar logs. O task role é o que o código da aplicação usa para acessar a AWS. Misturar os dois dá à aplicação permissões de que ela não precisa.
</details>

<details>
<summary>Você já usou isso em produção?</summary>

Responda com a sua experiência real. Sobre este projeto, uma resposta honesta é: "Escrevi o código com o SDK da AWS e testei com emuladores, incluindo repetição, queda no meio e DLQ. O Terraform foi validado, mas não aplicado. O que eu ainda aprenderia operando é ajuste de permissões, custo e comportamento sob carga."
</details>
