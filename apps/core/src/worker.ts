import { setTimeout as sleep } from 'node:timers/promises';
import { consumeOnce, createSqs } from '@contrata/messaging';
import { paymentResult } from '@contrata/shared';
import pino from 'pino';
import { loadConfig } from './config';
import { createDb } from './db';
import { applyPaymentResult } from './modules/contracts';
import { outboxLagSeconds, purgeOutbox, relayOutbox } from './outbox';

// Mesmo código e imagem da API, mas em outro processo: fila acumulada e tráfego HTTP escalam separadamente.
async function main() {
  const config = loadConfig();
  const log = pino({ level: config.LOG_LEVEL });
  const db = createDb();
  const sqs = createSqs();
  const abort = new AbortController();
  const { signal } = abort;

  /** Repete o passo, que devolve quanto tempo descansar. Se der erro (banco ou fila fora do ar), registra e espera 5 s. */
  async function loop(name: string, step: () => Promise<number>) {
    while (!signal.aborted) {
      const pauseMs = await step().catch((error: unknown) => {
        if (!signal.aborted) log.error({ err: error, loop: name }, 'loop failed');
        return 5_000;
      });
      if (pauseMs > 0) await sleep(pauseMs, undefined, { signal }).catch(() => {});
    }
  }

  for (const name of ['SIGTERM', 'SIGINT'] as const) process.once(name, () => abort.abort());
  log.info('worker started');

  await Promise.all([
    // 1. Envia para o SQS o que a API deixou no outbox. Achou algo? Busca mais na hora. Vazio? Descansa 500 ms.
    loop('outbox', async () => ((await relayOutbox(db, sqs, config.PAYMENT_REQUESTS_QUEUE_URL)) > 0 ? 0 : 500)),
    // 2. Recebe o resultado do pagamento e atualiza o contrato.
    loop('payment-results', async () => {
      await consumeOnce(
        sqs,
        config.PAYMENT_RESULTS_QUEUE_URL,
        async (message) => {
          const event = paymentResult.parse(JSON.parse(message.Body!));
          const result = await applyPaymentResult(db, event);
          log.info({ correlationId: event.correlationId, contractId: event.data.contractId, result }, 'payment result');
        },
        {
          waitSeconds: 20, // espera longa: quase nenhuma consulta vazia, e a mensagem chega na hora
          signal,
          onError: (error, message) => log.error({ err: error, messageId: message.MessageId }, 'message failed'),
        },
      );
      return 0;
    }),
    // 3. A cada minuto, registra o atraso do outbox (vira alarme no CloudWatch) e apaga mensagens antigas já enviadas.
    loop('housekeeping', async () => {
      log.info({ metric: 'outbox_lag', outboxLagSeconds: await outboxLagSeconds(db) }, 'outbox lag');
      await purgeOutbox(db);
      return 60_000;
    }),
  ]);
  await db.destroy();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
