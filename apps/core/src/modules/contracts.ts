import {
  uuidv7,
  type ContractDetail,
  type ContractView,
  type Page,
  type PaymentRequested,
  type PaymentResult,
  type Role,
  type SessionUser,
  type UserAction,
} from '@contrata/shared';
import type { Selectable } from 'kysely';
import type { Database, Db, Tx } from '../db';
import { AppError, notFound, staleVersion } from '../errors';
import { availableActions, nextStatus, type Action, type Actor } from './contract-rules';

type ContractRow = Selectable<Database['contracts']>;

const PAGE_SIZE = 20;
const partyColumn = (role: Role) => (role === 'CLIENT' ? 'contracts.client_id' : 'contracts.provider_id');

const contractsWithNames = (db: Db) =>
  db
    .selectFrom('contracts')
    .innerJoin('users as client', 'client.id', 'contracts.client_id')
    .innerJoin('users as provider', 'provider.id', 'contracts.provider_id')
    .selectAll('contracts')
    .select(['client.name as client_name', 'provider.name as provider_name']);

function toView(row: ContractRow & { client_name: string; provider_name: string }, role: Role): ContractView {
  return {
    id: row.id,
    serviceTitle: row.service_title,
    priceCents: row.price_cents,
    message: row.message,
    status: row.status,
    version: row.version,
    clientName: row.client_name,
    providerName: row.provider_name,
    createdAt: row.created_at.toISOString(),
    availableActions: availableActions(row.status, role),
  };
}

export async function listContracts(db: Db, user: SessionUser, cursor?: string): Promise<Page<ContractView>> {
  let query = contractsWithNames(db)
    .where(partyColumn(user.role), '=', user.id)
    .orderBy('contracts.id', 'desc')
    .limit(PAGE_SIZE + 1);
  if (cursor) query = query.where('contracts.id', '<', cursor);
  const rows = await query.execute();
  const items = rows.slice(0, PAGE_SIZE).map((row) => toView(row, user.role));
  return { items, nextCursor: rows.length > PAGE_SIZE ? items.at(-1)!.id : null };
}

export async function getContract(db: Db, user: SessionUser, id: string): Promise<ContractDetail> {
  const row = await contractsWithNames(db)
    .where('contracts.id', '=', id)
    // Contrato de outra pessoa responde 404, não 403: um 403 confirmaria que aquele id existe.
    .where(partyColumn(user.role), '=', user.id)
    .executeTakeFirst();
  if (!row) throw notFound('Contrato');
  const events = await db
    .selectFrom('contract_events')
    .leftJoin('users', 'users.id', 'contract_events.actor_id')
    .select(['action', 'to_status', 'detail', 'contract_events.created_at', 'users.name as actor_name'])
    .where('contract_id', '=', id)
    .orderBy('contract_events.id')
    .execute();
  return {
    ...toView(row, user.role),
    history: events.map((e) => ({
      action: e.action,
      toStatus: e.to_status,
      actorName: e.actor_name,
      detail: e.detail,
      at: e.created_at.toISOString(),
    })),
  };
}

interface ContractRequest {
  serviceId: string;
  message: string;
  idempotencyKey: string;
}

export async function requestContract(
  db: Db,
  user: SessionUser,
  input: ContractRequest & { correlationId: string },
): Promise<{ id: string; replayed: boolean }> {
  return db.transaction().execute(async (tx) => {
    // A repetição é verificada primeiro: quem tenta de novo recebe a resposta original, mesmo se o serviço foi pausado no meio.
    const replay = await findReplay(tx, user.id, input);
    if (replay) return replay;

    const service = await tx
      .selectFrom('services')
      .selectAll()
      .where('id', '=', input.serviceId)
      .where('active', '=', true)
      .executeTakeFirst();
    if (!service) throw notFound('Serviço');

    const created = await tx
      .insertInto('contracts')
      .values({
        id: uuidv7(),
        service_id: service.id,
        client_id: user.id,
        provider_id: service.provider_id,
        service_title: service.title,
        price_cents: service.price_cents,
        message: input.message,
        status: 'REQUESTED',
        idempotency_key: input.idempotencyKey,
      })
      .onConflict((oc) => oc.columns(['client_id', 'idempotency_key']).doNothing())
      .returning('id')
      .executeTakeFirst();
    // Dois pedidos iguais ao mesmo tempo: a restrição UNIQUE escolhe um vencedor, e o outro lê o resultado dele.
    if (!created) return (await findReplay(tx, user.id, input))!;

    await recordEvent(tx, created.id, {
      action: 'REQUEST',
      toStatus: 'REQUESTED',
      actorId: user.id,
      correlationId: input.correlationId,
    });
    return { id: created.id, replayed: false };
  });
}

async function findReplay(tx: Tx, clientId: string, input: ContractRequest) {
  const existing = await tx
    .selectFrom('contracts')
    .select(['id', 'service_id', 'message'])
    .where('client_id', '=', clientId)
    .where('idempotency_key', '=', input.idempotencyKey)
    .executeTakeFirst();
  if (!existing) return null;
  if (existing.service_id !== input.serviceId || existing.message !== input.message) {
    throw new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'Esta chave de idempotência já foi usada com outro conteúdo.');
  }
  return { id: existing.id, replayed: true };
}

export async function actOnContract(
  db: Db,
  user: SessionUser,
  id: string,
  input: { action: UserAction; expectedVersion: number; correlationId: string },
): Promise<void> {
  await db.transaction().execute(async (tx) => {
    const contract = await tx
      .selectFrom('contracts')
      .selectAll()
      .where('id', '=', id)
      .where(partyColumn(user.role), '=', user.id)
      .executeTakeFirst();
    if (!contract) throw notFound('Contrato');
    if (contract.version !== input.expectedVersion) throw staleVersion();
    await transition(tx, contract, input.action, user.role, { actorId: user.id, correlationId: input.correlationId });
  });
}

/**
 * O SQS entrega pelo menos uma vez e fora de ordem, então é preciso tolerar mensagem repetida ou atrasada.
 * Estado + número da tentativa bastam para reconhecer as duas; não é preciso uma tabela de mensagens já processadas.
 */
export async function applyPaymentResult(db: Db, message: PaymentResult): Promise<'applied' | 'ignored'> {
  const { contractId, attempt, outcome, reason } = message.data;
  return db.transaction().execute(async (tx) => {
    const contract = await tx.selectFrom('contracts').selectAll().where('id', '=', contractId).executeTakeFirst();
    if (!contract) throw new Error(`payment result for unknown contract ${contractId}`);
    if (contract.status !== 'PAYMENT_PENDING' || contract.payment_attempt !== attempt) return 'ignored';
    await transition(tx, contract, outcome === 'SUCCEEDED' ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_FAILED', 'SYSTEM', {
      actorId: null,
      correlationId: message.correlationId,
      detail: reason,
    });
    return 'applied';
  });
}

/** O único lugar que muda o estado de um contrato. Estado, histórico e mensagem são gravados juntos, ou nada é gravado. */
async function transition(
  tx: Tx,
  contract: ContractRow,
  action: Action,
  actor: Actor,
  meta: { actorId: string | null; correlationId: string; detail?: string | null },
) {
  const toStatus = nextStatus(contract.status, action, actor);
  const startsPayment = toStatus === 'PAYMENT_PENDING';
  const attempt = contract.payment_attempt + (startsPayment ? 1 : 0);

  const updated = await tx
    .updateTable('contracts')
    .set({ status: toStatus, version: contract.version + 1, payment_attempt: attempt })
    .where('id', '=', contract.id)
    .where('version', '=', contract.version) // trava otimista: quem chega em segundo não altera nenhuma linha
    .executeTakeFirst();
  if (updated.numUpdatedRows === 0n) throw staleVersion();

  await recordEvent(tx, contract.id, { action, toStatus, ...meta });

  if (startsPayment) {
    const message: PaymentRequested = {
      id: uuidv7(),
      type: 'payment.requested',
      occurredAt: new Date().toISOString(),
      correlationId: meta.correlationId,
      data: { contractId: contract.id, attempt, amountCents: contract.price_cents },
    };
    // Outbox: gravar aqui, em vez de chamar o SQS, evita "aceito no banco, mas a cobrança nunca foi enviada".
    await tx
      .insertInto('outbox')
      .values({ id: message.id, payload: JSON.stringify(message), published_at: null })
      .execute();
  }
}

async function recordEvent(
  tx: Tx,
  contractId: string,
  event: {
    action: string;
    toStatus: ContractRow['status'];
    actorId: string | null;
    correlationId: string;
    detail?: string | null;
  },
) {
  await tx
    .insertInto('contract_events')
    .values({
      contract_id: contractId,
      action: event.action,
      to_status: event.toStatus,
      actor_id: event.actorId,
      correlation_id: event.correlationId,
      detail: event.detail ?? null,
    })
    .execute();
}
