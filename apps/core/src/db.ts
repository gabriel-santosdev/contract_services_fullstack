import type { Category, ContractStatus, Role } from '@contrata/shared';
import { Kysely, PostgresDialect, type Generated, type JSONColumnType, type Transaction } from 'kysely';
import { Pool } from 'pg';

export interface Database {
  users: {
    id: string;
    email: string;
    name: string;
    role: Role;
    password_hash: string;
    created_at: Generated<Date>;
  };
  services: {
    id: string;
    provider_id: string;
    title: string;
    description: string;
    category: Category;
    price_cents: number;
    active: Generated<boolean>;
    created_at: Generated<Date>;
  };
  contracts: {
    id: string;
    service_id: string;
    client_id: string;
    provider_id: string;
    service_title: string;
    price_cents: number;
    message: string;
    status: ContractStatus;
    version: Generated<number>;
    payment_attempt: Generated<number>;
    idempotency_key: string;
    created_at: Generated<Date>;
  };
  contract_events: {
    id: Generated<string>;
    contract_id: string;
    action: string;
    to_status: ContractStatus;
    actor_id: string | null;
    detail: string | null;
    correlation_id: string;
    created_at: Generated<Date>;
  };
  outbox: {
    id: string;
    payload: JSONColumnType<object>;
    created_at: Generated<Date>;
    published_at: Date | null;
  };
}

export type Db = Kysely<Database>;
export type Tx = Transaction<Database>;

export function createDb(): Db {
  // max × número de instâncias precisa caber no max_connections do banco.
  const pool = new Pool({ max: 10, connectionTimeoutMillis: 5_000, statement_timeout: 10_000 });
  // Sem este ouvinte, uma conexão ociosa derrubada pelo servidor derrubaria o processo inteiro.
  pool.on('error', (error) => console.error(JSON.stringify({ level: 50, msg: 'idle pg connection lost', error: error.message })));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
