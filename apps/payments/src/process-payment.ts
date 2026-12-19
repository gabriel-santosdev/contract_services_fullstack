import { uuidv7, type PaymentRequested, type PaymentResult } from '@contrata/shared';
import type { PaymentGateway } from './gateway';
import type { PaymentStore } from './store';

export interface Dependencies {
  store: PaymentStore;
  gateway: PaymentGateway;
  publish: (result: PaymentResult) => Promise<void>;
}

/**
 * Pode rodar quantas vezes for para a mesma mensagem. Onde pode cair?
 *  - antes de cobrar: a reentrega encontra PROCESSING e cobra;
 *  - depois de cobrar, antes de gravar: a reentrega cobra com a MESMA chave, e o gateway devolve a mesma cobrança;
 *  - depois de gravar, antes de publicar: a reentrega encontra o estado final e só publica.
 * Como o SQS reentrega até tudo dar certo, este serviço não precisa de um outbox próprio.
 */
export async function processPayment(message: PaymentRequested, { store, gateway, publish }: Dependencies) {
  const { contractId, attempt, amountCents } = message.data;
  const paymentId = `${contractId}#${attempt}`;

  let payment = await store.begin({ paymentId, contractId, attempt, amountCents });
  if (payment.status === 'PROCESSING') {
    const result = await gateway.charge({ idempotencyKey: paymentId, amountCents, attempt });
    payment = await store.finish(paymentId, result);
  }
  if (payment.status === 'PROCESSING') throw new Error(`payment ${paymentId} was not finished`);

  await publish({
    id: uuidv7(),
    type: 'payment.result',
    occurredAt: new Date().toISOString(),
    correlationId: message.correlationId,
    data: { contractId, attempt, outcome: payment.status, reason: payment.reason },
  });
  return payment;
}
