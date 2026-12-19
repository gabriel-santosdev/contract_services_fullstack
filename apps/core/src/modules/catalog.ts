import {
  uuidv7,
  type createServiceInput,
  type listServicesQuery,
  type Page,
  type ServiceView,
  type SessionUser,
} from '@contrata/shared';
import type { Selectable } from 'kysely';
import type { z } from 'zod';
import type { Database, Db } from '../db';
import { notFound } from '../errors';

const servicesWithProvider = (db: Db) =>
  db
    .selectFrom('services')
    .innerJoin('users', 'users.id', 'services.provider_id')
    .selectAll('services')
    .select('users.name as provider_name');

const toView = (row: Selectable<Database['services']> & { provider_name: string }): ServiceView => ({
  id: row.id,
  title: row.title,
  description: row.description,
  category: row.category,
  priceCents: row.price_cents,
  active: row.active,
  providerName: row.provider_name,
});

export async function listServices(db: Db, filter: z.infer<typeof listServicesQuery>): Promise<Page<ServiceView>> {
  let query = servicesWithProvider(db)
    .where('services.active', '=', true)
    .orderBy('services.id', 'desc')
    .limit(filter.limit + 1); // uma linha a mais responde "existe próxima página?" sem precisar de COUNT
  if (filter.category) query = query.where('category', '=', filter.category);
  if (filter.cursor) query = query.where('services.id', '<', filter.cursor);
  if (filter.q) {
    const pattern = `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`;
    query = query.where((eb) => eb.or([eb('title', 'ilike', pattern), eb('description', 'ilike', pattern)]));
  }
  const rows = await query.execute();
  const items = rows.slice(0, filter.limit).map(toView);
  return { items, nextCursor: rows.length > filter.limit ? items.at(-1)!.id : null };
}

export async function getService(db: Db, id: string): Promise<ServiceView> {
  const row = await servicesWithProvider(db)
    .where('services.id', '=', id)
    .where('services.active', '=', true)
    .executeTakeFirst();
  if (!row) throw notFound('Serviço');
  return toView(row);
}

export async function listOwnServices(db: Db, user: SessionUser): Promise<ServiceView[]> {
  const rows = await servicesWithProvider(db)
    .where('provider_id', '=', user.id)
    .orderBy('services.id', 'desc')
    .limit(100)
    .execute();
  return rows.map(toView);
}

export async function createService(db: Db, user: SessionUser, input: z.infer<typeof createServiceInput>) {
  const id = uuidv7();
  await db
    .insertInto('services')
    .values({
      id,
      provider_id: user.id,
      title: input.title,
      description: input.description,
      category: input.category,
      price_cents: input.priceCents,
    })
    .execute();
  return { id };
}

export async function setServiceActive(db: Db, user: SessionUser, id: string, active: boolean) {
  const result = await db
    .updateTable('services')
    .set({ active })
    .where('id', '=', id)
    .where('provider_id', '=', user.id)
    .executeTakeFirst();
  if (result.numUpdatedRows === 0n) throw notFound('Serviço');
}
