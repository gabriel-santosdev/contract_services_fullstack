import type { SQSClient } from '@aws-sdk/client-sqs';
import { sendBatch } from '@contrata/messaging';
import { sql } from 'kysely';
import type { Db } from './db';

const BATCH = 10;

/**
 * Envia as mensagens pendentes. SKIP LOCKED permite vários workers sem que dois peguem as mesmas linhas.
 * Se o processo morrer entre enviar e confirmar a transação, a mensagem sai duas vezes (entrega "pelo menos uma vez").
 * É por isso que todo consumidor precisa ser idempotente.
 */
export async function relayOutbox(db: Db, sqs: SQSClient, queueUrl: string): Promise<number> {
  return db.transaction().execute(async (tx) => {
    const rows = await tx
      .selectFrom('outbox')
      .select(['id', 'payload'])
      .where('published_at', 'is', null)
      .orderBy('id')
      .limit(BATCH)
      .forUpdate()
      .skipLocked()
      .execute();
    const sent = await sendBatch(sqs, queueUrl, rows.map((r) => ({ id: r.id, body: JSON.stringify(r.payload) })));
    if (sent.size > 0) {
      await tx.updateTable('outbox').set({ published_at: new Date() }).where('id', 'in', [...sent]).execute();
    }
    return sent.size;
  });
}

/** Idade, em segundos, da mensagem mais antiga ainda não enviada: mostra se o worker está dando conta. */
export async function outboxLagSeconds(db: Db): Promise<number> {
  const row = await db
    .selectFrom('outbox')
    .select(sql<number>`coalesce(extract(epoch from now() - min(created_at)), 0)::float8`.as('lag'))
    .where('published_at', 'is', null)
    .executeTakeFirstOrThrow();
  return row.lag;
}

export async function purgeOutbox(db: Db): Promise<void> {
  await db.deleteFrom('outbox').where('published_at', '<', sql<Date>`now() - interval '7 days'`).execute();
}
