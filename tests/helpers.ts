import { randomUUID } from 'node:crypto';
import type { Role } from '@contrata/shared';
import { buildApp } from '../apps/core/src/app';
import { loadConfig } from '../apps/core/src/config';
import { createDb } from '../apps/core/src/db';

type Method = 'GET' | 'POST' | 'PATCH';

/** A API real sobre o Postgres real; só a porta TCP fica de fora. */
export function createTestApp() {
  const db = createDb();
  const app = buildApp(loadConfig(), db);
  let nextIp = 1;

  async function signUp(role: Role) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: `10.0.0.${nextIp++}`, // um endereço para cada, para o limite de tentativas não achar que são a mesma pessoa
      payload: { name: `${role} de teste`, email: `${randomUUID()}@test.dev`, password: 'secret-123', role },
    });
    expect(response.statusCode).toBe(201);
    const cookies = { session: response.cookies[0]!.value };
    return (method: Method, url: string, payload?: object, headers: Record<string, string> = {}) =>
      app.inject({ method, url, payload, headers, cookies });
  }
  type Session = Awaited<ReturnType<typeof signUp>>;

  async function publishService(provider: Session, priceCents = 10_000, title = 'Serviço de teste') {
    const response = await provider('POST', '/api/services', {
      title,
      description: 'Descrição longa o bastante para passar na validação.',
      category: 'TECNOLOGIA',
      priceCents,
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string }>().id;
  }
  const requestContract = (client: Session, serviceId: string, key: string = randomUUID(), message = 'Preciso para sexta.') =>
    client('POST', '/api/contracts', { serviceId, message }, { 'idempotency-key': key });

  const act = (session: Session, id: string, action: string, expectedVersion: number) =>
    session('POST', `/api/contracts/${id}/transitions`, { action, expectedVersion });

  return {
    app,
    db,
    signUp,
    publishService,
    requestContract,
    act,
    async close() {
      await app.close();
      await db.destroy();
    },
  };
}
