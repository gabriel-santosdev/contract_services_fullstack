import { randomUUID } from 'node:crypto';
import type { PaymentRequested, PaymentResult } from '@contrata/shared';
import { simulatedGateway, type ChargeRequest } from './gateway';
import { processPayment } from './process-payment';
import { createPaymentStore } from './store';

const store = createPaymentStore(process.env.PAYMENTS_TABLE!);

const request = (amountCents = 10_000, attempt = 1): PaymentRequested => ({
  id: randomUUID(),
  type: 'payment.requested',
  occurredAt: new Date().toISOString(),
  correlationId: 'test',
  data: { contractId: randomUUID(), attempt, amountCents },
});

function setup() {
  const charges: ChargeRequest[] = [];
  const published: PaymentResult[] = [];
  return {
    charges,
    published,
    deps: {
      store,
      gateway: {
        charge: async (charge: ChargeRequest) => {
          charges.push(charge);
          return simulatedGateway.charge(charge);
        },
      },
      publish: async (result: PaymentResult) => void published.push(result),
    },
  };
}

describe('processPayment (com um emulador de DynamoDB)', () => {
  it('cobra uma vez quando a mesma mensagem chega duas vezes, e publica nas duas', async () => {
    const { charges, published, deps } = setup();
    const message = request();
    await processPayment(message, deps);
    await processPayment(message, deps);
    expect(charges).toHaveLength(1);
    expect(published.map((p) => p.data.outcome)).toEqual(['SUCCEEDED', 'SUCCEEDED']);
  });

  it('recupera-se de uma queda entre gravar e publicar sem cobrar de novo', async () => {
    const { charges, published, deps } = setup();
    const message = request();
    const broken = { ...deps, publish: () => Promise.reject(new Error('SQS down')) };
    await expect(processPayment(message, broken)).rejects.toThrow('SQS down');
    await processPayment(message, deps);
    expect(charges).toHaveLength(1);
    expect(published).toHaveLength(1);
  });

  it('repete a cobrança com a mesma chave quando cai antes de gravar', async () => {
    const { charges, deps } = setup();
    const message = request();
    const broken = { ...deps, store: { ...store, finish: () => Promise.reject(new Error('DynamoDB down')) } };
    await expect(processPayment(message, broken)).rejects.toThrow('DynamoDB down');
    await processPayment(message, deps);
    expect(charges).toHaveLength(2);
    expect(new Set(charges.map((c) => c.idempotencyKey)).size).toBe(1);
  });

  it('trata uma nova tentativa como uma nova cobrança', async () => {
    const { charges, published, deps } = setup();
    const first = request(5_013, 1);
    await processPayment(first, deps);
    await processPayment({ ...first, data: { ...first.data, attempt: 2 } }, deps);
    expect(charges).toHaveLength(2);
    expect(published.map((p) => p.data.outcome)).toEqual(['FAILED', 'SUCCEEDED']);
  });
});
