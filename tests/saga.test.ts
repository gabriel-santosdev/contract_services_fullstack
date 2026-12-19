import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { consumeOnce, createSqs, sendBatch } from '@contrata/messaging';
import { paymentResult, type ContractDetail, type PaymentResult } from '@contrata/shared';
import { applyPaymentResult } from '../apps/core/src/modules/contracts';
import { relayOutbox } from '../apps/core/src/outbox';
import { pollOnce } from '../apps/payments/src/local';
import { createTestApp } from './helpers';

// Os dois serviços conversando de verdade: Postgres -> outbox -> SQS -> handler da Lambda -> DynamoDB -> SQS -> Postgres.
const t = createTestApp();
const sqs = createSqs();
const requests = process.env.PAYMENT_REQUESTS_QUEUE_URL!;
const results = process.env.PAYMENT_RESULTS_QUEUE_URL!;
afterAll(async () => {
  sqs.destroy();
  await t.close();
});

async function pump() {
  await relayOutbox(t.db, sqs, requests);
  await pollOnce(sqs, 0);
  await consumeOnce(
    sqs,
    results,
    async (m) => void (await applyPaymentResult(t.db, paymentResult.parse(JSON.parse(m.Body!)))),
    { waitSeconds: 0, onError: () => {} },
  );
}

async function acceptedContract(priceCents: number) {
  const [client, provider] = await Promise.all([t.signUp('CLIENT'), t.signUp('PROVIDER')]);
  const serviceId = await t.publishService(provider, priceCents);
  const id = (await t.requestContract(client, serviceId)).json<{ id: string }>().id;
  expect((await t.act(provider, id, 'ACCEPT', 1)).json().status).toBe('PAYMENT_PENDING');
  const read = async () => (await client('GET', `/api/contracts/${id}`)).json<ContractDetail>();
  const waitFor = async (status: string) => {
    for (let i = 0; i < 40; i++) {
      const contract = await read();
      if (contract.status === status) return contract;
      await pump();
    }
    throw new Error(`contract ${id} never reached ${status}`);
  };
  return { client, id, read, waitFor };
}

const result = (contractId: string, attempt: number, outcome: 'SUCCEEDED' | 'FAILED'): PaymentResult => ({
  id: randomUUID(),
  type: 'payment.result',
  occurredAt: new Date().toISOString(),
  correlationId: 'late',
  data: { contractId, attempt, outcome, reason: null },
});

it('ativa o contrato após o pagamento, mantendo o correlationId de ponta a ponta', async () => {
  const { id, waitFor } = await acceptedContract(10_000);
  await waitFor('ACTIVE');
  const events = await t.db
    .selectFrom('contract_events')
    .select(['action', 'correlation_id'])
    .where('contract_id', '=', id)
    .orderBy('id')
    .execute();
  expect(events.map((e) => e.action)).toEqual(['REQUEST', 'ACCEPT', 'PAYMENT_SUCCEEDED']);
  expect(events[2]!.correlation_id).toBe(events[1]!.correlation_id);
});

it('recupera-se de um pagamento recusado e ignora um resultado atrasado da primeira tentativa', async () => {
  const { client, id, read, waitFor } = await acceptedContract(5_013);
  const failed = await waitFor('PAYMENT_FAILED');
  expect(failed.availableActions).toContain('RETRY_PAYMENT');

  await t.act(client, id, 'RETRY_PAYMENT', failed.version);
  expect(await applyPaymentResult(t.db, result(id, 1, 'FAILED'))).toBe('ignored');
  expect((await read()).status).toBe('PAYMENT_PENDING');

  const active = await waitFor('ACTIVE');
  expect(await applyPaymentResult(t.db, result(id, 2, 'SUCCEEDED'))).toBe('ignored');
  expect((await read()).version).toBe(active.version);
});

it('manda a mensagem defeituosa para a DLQ sem travar a saudável ao lado', async () => {
  const poison = `not json ${randomUUID()}`;
  await sendBatch(sqs, requests, [{ id: 'poison', body: poison }]);
  const { waitFor } = await acceptedContract(10_000);
  await waitFor('ACTIVE');

  const dead: string[] = [];
  for (let i = 0; i < 20 && !dead.includes(poison); i++) {
    await sleep(350); // nos testes, o tempo de visibilidade do emulador é de 300 ms
    await pump();
    await consumeOnce(sqs, `${requests}-dlq`, async (m) => void dead.push(m.Body!), { waitSeconds: 0, onError: () => {} });
  }
  expect(dead).toContain(poison);
});
