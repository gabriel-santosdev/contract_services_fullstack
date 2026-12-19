import { createSqs, sendBatch } from '@contrata/messaging';
import { paymentRequested, type PaymentResult } from '@contrata/shared';
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { simulatedGateway } from './gateway';
import { processPayment } from './process-payment';
import { createPaymentStore } from './store';

// Fora do handler: são criados quando a Lambda inicia (cold start) e reaproveitados nas execuções seguintes.
const sqs = createSqs();
const store = createPaymentStore(process.env.PAYMENTS_TABLE!);

async function publish(result: PaymentResult) {
  const message = { id: result.id, body: JSON.stringify(result) };
  const sent = await sendBatch(sqs, process.env.PAYMENT_RESULTS_QUEUE_URL!, [message]);
  if (!sent.has(result.id)) throw new Error('SQS refused the payment result');
}

function log(level: 'info' | 'error', fields: object) {
  if (process.env.LOG_LEVEL !== 'silent') console[level](JSON.stringify({ service: 'payments', ...fields }));
}

/** Informa as falhas uma a uma: sem batchItemFailures, uma mensagem ruim faria o lote inteiro ser reentregue. */
export async function handler(event: Pick<SQSEvent, 'Records'>): Promise<SQSBatchResponse> {
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];
  await Promise.all(
    event.Records.map(async (record) => {
      try {
        const message = paymentRequested.parse(JSON.parse(record.body));
        const { paymentId, status } = await processPayment(message, { store, gateway: simulatedGateway, publish });
        log('info', { correlationId: message.correlationId, paymentId, status });
      } catch (error) {
        log('error', { messageId: record.messageId, error: String(error) });
        batchItemFailures.push({ itemIdentifier: record.messageId });
      }
    }),
  );
  return { batchItemFailures };
}
