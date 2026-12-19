import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ROLES, uuidv7, type loginInput, type registerInput, type SessionUser } from '@contrata/shared';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import type { Db } from '../db';
import { AppError } from '../errors';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export const SESSION_SECONDS = 8 * 60 * 60;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':') as [string, string];
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

// Conferida quando o e-mail não existe, para que o tempo de resposta não revele quem tem conta.
const dummyHash = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

export async function register(db: Db, input: z.infer<typeof registerInput>): Promise<SessionUser> {
  const user = { id: uuidv7(), name: input.name, role: input.role };
  const inserted = await db
    .insertInto('users')
    .values({ ...user, email: input.email, password_hash: await hashPassword(input.password) })
    .onConflict((oc) => oc.column('email').doNothing())
    .executeTakeFirst();
  if (inserted.numInsertedOrUpdatedRows === 0n) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Já existe uma conta com este e-mail.');
  }
  return user;
}

export async function login(db: Db, input: z.infer<typeof loginInput>): Promise<SessionUser> {
  const user = await db.selectFrom('users').selectAll().where('email', '=', input.email).executeTakeFirst();
  const matches = await verifyPassword(input.password, user?.password_hash ?? dummyHash);
  if (!user || !matches) throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
  return { id: user.id, name: user.name, role: user.role };
}

const claims = z.object({ sub: z.uuid(), name: z.string(), role: z.enum(ROLES) });

export function createTokens(secret: string) {
  const key = new TextEncoder().encode(secret);
  return {
    sign: (user: SessionUser) =>
      new SignJWT({ name: user.name, role: user.role })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(user.id)
        .setExpirationTime(`${SESSION_SECONDS}s`)
        .sign(key),
    async verify(token: string): Promise<SessionUser | null> {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
        const { sub, name, role } = claims.parse(payload);
        return { id: sub, name, role };
      } catch {
        return null;
      }
    },
  };
}
