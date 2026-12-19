import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import {
  createContractInput,
  createServiceInput,
  idempotencyKey,
  listServicesQuery,
  loginInput,
  registerInput,
  transitionInput,
  updateServiceInput,
  type ApiError,
  type Role,
  type SessionUser,
} from '@contrata/shared';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';
import type { Config } from './config';
import type { Db } from './db';
import { AppError } from './errors';
import * as catalog from './modules/catalog';
import * as contracts from './modules/contracts';
import * as identity from './modules/identity';

const COOKIE = 'session';
const idParam = z.object({ id: z.uuid() });

/** Recebe as dependências prontas e não abre porta nenhuma; por isso os testes chamam a API direto, com inject(). */
export function buildApp(config: Config, db: Db) {
  const app = Fastify({
    logger: { level: config.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization'] },
    // O id da requisição é o correlationId que acompanha o contrato pelas filas.
    genReqId: () => randomUUID(),
    // Só acredita no X-Forwarded-For quando ele vem da rede privada, onde fica o balanceador de carga.
    // Com `true`, qualquer pessoa falsificaria o próprio IP e escaparia do limite de tentativas.
    trustProxy: ['loopback', 'uniquelocal'],
    bodyLimit: 64 * 1024,
  });
  const tokens = identity.createTokens(config.JWT_SECRET);

  app.register(cookie);
  app.register(rateLimit, { global: false });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-correlation-id', request.id);
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const send = (status: number, code: string, message: string) =>
      reply.status(status).send({ error: { code, message } } satisfies ApiError);
    if (error instanceof AppError) return send(error.httpStatus, error.code, error.message);
    if (error instanceof ZodError) {
      return send(400, 'INVALID_INPUT', error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    if (error.statusCode === 429) return send(429, 'RATE_LIMITED', 'Muitas tentativas. Aguarde um minuto.');
    if (error.statusCode && error.statusCode < 500) return send(error.statusCode, 'BAD_REQUEST', error.message);
    request.log.error({ err: error }, 'unexpected error');
    return send(500, 'INTERNAL', 'Erro inesperado. Tente novamente.');
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } } satisfies ApiError),
  );

  async function requireUser(request: FastifyRequest, role?: Role): Promise<SessionUser> {
    const token = request.cookies[COOKIE];
    const user = token ? await tokens.verify(token) : null;
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.');
    if (role && user.role !== role) throw new AppError(403, 'WRONG_ROLE', 'Seu perfil não permite essa ação.');
    return user;
  }
  async function openSession(reply: FastifyReply, user: SessionUser) {
    reply.setCookie(COOKIE, await tokens.sign(user), {
      httpOnly: true, // fora do alcance do JavaScript: um script malicioso (XSS) não consegue roubar
      sameSite: 'lax', // não é enviado em POST vindo de outro site, o que protege contra CSRF
      secure: config.COOKIE_SECURE,
      path: '/',
      maxAge: identity.SESSION_SECONDS,
    });
    return user;
  }

  // Não consulta o banco de propósito: senão, um banco lento faria o balanceador derrubar instâncias saudáveis.
  app.get('/api/health', async () => ({ status: 'ok' }));

  // As rotas ficam em plugins para carregar depois do rate-limit, que precisa observar o registro de cada rota.
  app.register(async (routes) => {
    const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
    routes.post('/api/auth/register', limited, async (request, reply) => {
      const user = await identity.register(db, registerInput.parse(request.body));
      return openSession(reply.status(201), user);
    });
    routes.post('/api/auth/login', limited, async (request, reply) =>
      openSession(reply, await identity.login(db, loginInput.parse(request.body))),
    );
    routes.post('/api/auth/logout', async (_request, reply) =>
      reply.clearCookie(COOKIE, { path: '/' }).status(204).send(),
    );
    routes.get('/api/auth/me', async (request) => requireUser(request));
  });

  app.register(async (routes) => {
    routes.get('/api/services', async (request) => catalog.listServices(db, listServicesQuery.parse(request.query)));
    routes.get('/api/services/mine', async (request) =>
      catalog.listOwnServices(db, await requireUser(request, 'PROVIDER')),
    );
    routes.get('/api/services/:id', async (request) => catalog.getService(db, idParam.parse(request.params).id));
    routes.post('/api/services', async (request, reply) => {
      const user = await requireUser(request, 'PROVIDER');
      return reply.status(201).send(await catalog.createService(db, user, createServiceInput.parse(request.body)));
    });
    routes.patch('/api/services/:id', async (request, reply) => {
      const user = await requireUser(request, 'PROVIDER');
      const { active } = updateServiceInput.parse(request.body);
      await catalog.setServiceActive(db, user, idParam.parse(request.params).id, active);
      return reply.status(204).send();
    });
  });

  app.register(async (routes) => {
    routes.get('/api/contracts', async (request) => {
      const user = await requireUser(request);
      const { cursor } = z.object({ cursor: z.uuid().optional() }).parse(request.query);
      return contracts.listContracts(db, user, cursor);
    });
    routes.get('/api/contracts/:id', async (request) =>
      contracts.getContract(db, await requireUser(request), idParam.parse(request.params).id),
    );
    routes.post('/api/contracts', async (request, reply) => {
      const user = await requireUser(request, 'CLIENT');
      const key = idempotencyKey.safeParse(request.headers['idempotency-key']);
      if (!key.success) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Envie o cabeçalho Idempotency-Key.');
      const { id, replayed } = await contracts.requestContract(db, user, {
        ...createContractInput.parse(request.body),
        idempotencyKey: key.data,
        correlationId: request.id,
      });
      return reply.status(replayed ? 200 : 201).send({ id });
    });
    routes.post('/api/contracts/:id/transitions', async (request) => {
      const user = await requireUser(request);
      const { id } = idParam.parse(request.params);
      await contracts.actOnContract(db, user, id, {
        ...transitionInput.parse(request.body),
        correlationId: request.id,
      });
      return contracts.getContract(db, user, id);
    });
  });

  return app;
}
