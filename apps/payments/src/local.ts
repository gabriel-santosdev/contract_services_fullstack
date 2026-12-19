import { setTimeout as sleep } from 'node:timers/promises';
import { consumeOnce, createSqs } from '@contrata/messaging';
import type { SQSRecord } from 'aws-lambda';
import { handler } from './handler';

/** Faz o papel da AWS, que lê a fila e chama a Lambda: consulta o SQS e chama o mesmo handler. Nunca vai para produção. */
export async function pollOnce(sqs: ReturnType<typeof createSqs>, waitSeconds: number) {
  return consumeOnce(
    sqs,
    process.env.PAYMENT_REQUESTS_QUEUE_URL!,
    async (message) => {
      const record = { messageId: message.MessageId!, body: message.Body! } as SQSRecord;
      const { batchItemFailures } = await handler({ Records: [record] });
      if (batchItemFailures.length > 0) throw new Error('reported by the handler');
    },
    { waitSeconds, onError: () => {} }, // o handler já registrou o erro
  );
}

async function main() {
  const sqs = createSqs();
  for (;;) {
    await pollOnce(sqs, 20).catch(async (error) => {
      console.error(String(error));
      await sleep(2_000);
    });
  }
}

if (require.main === module) void main();
