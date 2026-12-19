import { randomUUID } from 'node:crypto';
import type { ContractDetail, Page, ServiceView } from '@contrata/shared';
import { createTestApp } from './helpers';

const t = createTestApp();
afterAll(() => t.close());

async function scenario(priceCents?: number) {
  const [client, provider] = await Promise.all([t.signUp('CLIENT'), t.signUp('PROVIDER')]);
  const serviceId = await t.publishService(provider, priceCents);
  const id = (await t.requestContract(client, serviceId)).json<{ id: string }>().id;
  return { client, provider, serviceId, id };
}

describe('contratos', () => {
  it('cria um único contrato quando o mesmo pedido chega cinco vezes ao mesmo tempo', async () => {
    const { client, serviceId } = await scenario();
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 5 }, () => t.requestContract(client, serviceId, key)));
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(responses.map((r) => r.json().id)).size).toBe(1);
  });

  it('recusa a mesma chave de idempotência com outro conteúdo', async () => {
    const { client, serviceId } = await scenario();
    const key = randomUUID();
    await t.requestContract(client, serviceId, key);
    const response = await t.requestContract(client, serviceId, key, 'Outro pedido, outro texto.');
    expect(response.statusCode).toBe(422);
  });

  it('deixa vencer só uma de duas decisões simultâneas', async () => {
    const { client, provider, id } = await scenario();
    const responses = await Promise.all([t.act(provider, id, 'ACCEPT', 1), t.act(client, id, 'CANCEL', 1)]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const { status, history } = (await client('GET', `/api/contracts/${id}`)).json<ContractDetail>();
    expect(history).toHaveLength(2);
    const outbox = await t.db.selectFrom('outbox').select('payload').execute();
    const charges = outbox.filter((row) => JSON.stringify(row.payload).includes(id));
    expect(charges).toHaveLength(status === 'PAYMENT_PENDING' ? 1 : 0);
  });

  it('esconde o contrato de quem não faz parte dele', async () => {
    const { id } = await scenario();
    const stranger = await t.signUp('CLIENT');
    expect((await stranger('GET', `/api/contracts/${id}`)).statusCode).toBe(404);
    expect((await t.act(stranger, id, 'CANCEL', 1)).statusCode).toBe(404);
  });

  it('não deixa o cliente aceitar o próprio pedido', async () => {
    const { client, id } = await scenario();
    expect((await t.act(client, id, 'ACCEPT', 1)).statusCode).toBe(403);
  });

  it('recusa pedido para um serviço pausado', async () => {
    const { client, provider, serviceId } = await scenario();
    await provider('PATCH', `/api/services/${serviceId}`, { active: false });
    expect((await t.requestContract(client, serviceId)).statusCode).toBe(404);
  });
});

describe('catálogo', () => {
  it('percorre todas as páginas mostrando cada serviço uma única vez', async () => {
    const provider = await t.signUp('PROVIDER');
    const marker = `Paginado ${randomUUID()}`;
    for (let i = 0; i < 5; i++) await t.publishService(provider, 10_000, marker);
    const seen: string[] = [];
    let cursor: string | null = '';
    do {
      const query: string = new URLSearchParams({ q: marker, limit: '2', ...(cursor && { cursor }) }).toString();
      const page: Page<ServiceView> = (await t.app.inject(`/api/services?${query}`)).json();
      seen.push(...page.items.map((s) => s.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('trata % na busca como texto, não como curinga', async () => {
    const provider = await t.signUp('PROVIDER');
    await t.publishService(provider);
    expect((await t.app.inject('/api/services?q=%25%25')).json().items).toEqual([]);
  });
});

describe('sessões', () => {
  it('exige sessão e o papel certo', async () => {
    expect((await t.app.inject('/api/contracts')).statusCode).toBe(401);
    const client = await t.signUp('CLIENT');
    expect((await client('GET', '/api/services/mine')).statusCode).toBe(403);
  });

  it('limita tentativas de adivinhar a senha', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) {
      const response = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.9.9.9',
        payload: { email: 'nobody@test.dev', password: 'wrong-password' },
      });
      codes.push(response.statusCode);
    }
    expect(codes[0]).toBe(401);
    expect(codes.at(-1)).toBe(429);
  });
});
