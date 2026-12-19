import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// SQL puro de propósito: as restrições CHECK e os índices parciais são a parte importante, e nada os descreve melhor.
export const migrations: Record<string, Migration> = {
  '001_initial': {
    async up(db) {
      await sql`
        CREATE TABLE users (
          id            uuid PRIMARY KEY,
          email         text NOT NULL UNIQUE,
          name          text NOT NULL,
          role          text NOT NULL CHECK (role IN ('CLIENT', 'PROVIDER')),
          password_hash text NOT NULL,
          created_at    timestamptz NOT NULL DEFAULT now()
        )`.execute(db);

      await sql`
        CREATE TABLE services (
          id          uuid PRIMARY KEY,
          provider_id uuid NOT NULL REFERENCES users (id),
          title       text NOT NULL,
          description text NOT NULL,
          category    text NOT NULL,
          price_cents integer NOT NULL CHECK (price_cents > 0),
          active      boolean NOT NULL DEFAULT true,
          created_at  timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
      await sql`CREATE INDEX services_catalog ON services (category, id DESC) WHERE active`.execute(db);
      await sql`CREATE INDEX services_by_provider ON services (provider_id, id DESC)`.execute(db);

      // service_title e price_cents são uma cópia: editar o serviço não pode mudar um contrato já feito.
      await sql`
        CREATE TABLE contracts (
          id              uuid PRIMARY KEY,
          service_id      uuid NOT NULL REFERENCES services (id),
          client_id       uuid NOT NULL REFERENCES users (id),
          provider_id     uuid NOT NULL REFERENCES users (id),
          service_title   text NOT NULL,
          price_cents     integer NOT NULL CHECK (price_cents > 0),
          message         text NOT NULL,
          status          text NOT NULL CHECK (status IN (
            'REQUESTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED')),
          version         integer NOT NULL DEFAULT 1,
          payment_attempt integer NOT NULL DEFAULT 0,
          idempotency_key text NOT NULL,
          created_at      timestamptz NOT NULL DEFAULT now(),
          UNIQUE (client_id, idempotency_key)
        )`.execute(db);
      await sql`CREATE INDEX contracts_by_client ON contracts (client_id, id DESC)`.execute(db);
      await sql`CREATE INDEX contracts_by_provider ON contracts (provider_id, id DESC)`.execute(db);

      await sql`
        CREATE TABLE contract_events (
          id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          contract_id    uuid NOT NULL REFERENCES contracts (id),
          action         text NOT NULL,
          to_status      text NOT NULL,
          actor_id       uuid REFERENCES users (id),
          detail         text,
          correlation_id text NOT NULL,
          created_at     timestamptz NOT NULL DEFAULT now()
        )`.execute(db);
      await sql`CREATE INDEX contract_events_by_contract ON contract_events (contract_id, id)`.execute(db);

      await sql`
        CREATE TABLE outbox (
          id           uuid PRIMARY KEY,
          payload      jsonb NOT NULL,
          created_at   timestamptz NOT NULL DEFAULT now(),
          published_at timestamptz
        )`.execute(db);
      // Índice parcial: o worker consulta o tempo todo, e aqui só entra o que ainda não foi enviado.
      await sql`CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL`.execute(db);
    },
  },
};
