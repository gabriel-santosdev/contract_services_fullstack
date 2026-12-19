// Sobe um Postgres real (binários embarcados), um emulador de DynamoDB e um de SQS, e devolve as variáveis de ambiente.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import dynalite from 'dynalite';
import EmbeddedPostgres from 'embedded-postgres';
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { startSqs } from './sqs-emulator.mjs';

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** Fechar o terminal à força pode deixar o Postgres rodando sem ninguém no comando. */
async function stopOrphan(databaseDir) {
  const platform = process.platform === 'win32' ? 'windows' : process.platform;
  const { pg_ctl } = await import(`@embedded-postgres/${platform}-${process.arch}`);
  try {
    execFileSync(pg_ctl, ['stop', '-D', databaseDir, '-m', 'fast', '-w'], { stdio: 'ignore' });
  } catch {
    // Não estava rodando: só sobrou o arquivo de pid, e o Postgres resolve isso sozinho.
  }
}

/** Com `dataDir`, os dados do Postgres sobrevivem ao reinício (dev). Sem ele, tudo é temporário (testes). */
export async function startLocalCloud({ dataDir, ports = {} } = {}) {
  // Vem primeiro porque, se a porta estiver ocupada, há outra sessão viva, e o banco dela não pode ser tocado.
  const sqs = await startSqs({ port: ports.sqs ?? 0, visibilityMs: dataDir ? 5_000 : 300 });

  const databaseDir = dataDir ?? (await mkdtemp(join(tmpdir(), 'contrata-pg-')));
  const pgPort = ports.postgres ?? (await freePort());
  const output = [];
  const postgres = new EmbeddedPostgres({
    databaseDir,
    port: pgPort,
    user: 'contrata',
    password: 'contrata',
    persistent: true,
    // Os processos de E/S do Postgres 18 sobrevivem a um encerramento forçado no Windows e prendem a porta; o modo sync não os cria.
    postgresFlags: ['-c', 'io_method=sync'],
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (line) => output.push(String(line)),
    onError: (line) => output.push(String(line)),
  });
  const isNew = !existsSync(join(databaseDir, 'PG_VERSION'));
  if (existsSync(join(databaseDir, 'postmaster.pid'))) await stopOrphan(databaseDir);
  try {
    if (isNew) await postgres.initialise();
    await postgres.start();
    if (isNew) await postgres.createDatabase('contrata');
  } catch (error) {
    throw new Error(`Postgres did not start:\n${output.slice(-15).join('\n')}`, { cause: error });
  }

  const dynamo = dynalite({ createTableMs: 0 });
  await new Promise((resolve, reject) => dynamo.once('error', reject).listen(ports.dynamo ?? 0, '127.0.0.1', resolve));

  const env = {
    PGHOST: '127.0.0.1',
    PGPORT: String(pgPort),
    PGUSER: 'contrata',
    PGPASSWORD: 'contrata',
    PGDATABASE: 'contrata',
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: 'local',
    AWS_SECRET_ACCESS_KEY: 'local',
    AWS_ENDPOINT_URL_SQS: sqs.url,
    AWS_ENDPOINT_URL_DYNAMODB: `http://127.0.0.1:${dynamo.address().port}`,
    PAYMENT_REQUESTS_QUEUE_URL: `${sqs.url}/000000000000/payment-requests`,
    PAYMENT_RESULTS_QUEUE_URL: `${sqs.url}/000000000000/payment-results`,
    PAYMENTS_TABLE: 'payments',
    JWT_SECRET: 'local-only-secret-never-used-in-aws-000',
  };

  const client = new DynamoDBClient({
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT_URL_DYNAMODB,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  await client.send(
    new CreateTableCommand({
      TableName: env.PAYMENTS_TABLE,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [{ AttributeName: 'paymentId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'paymentId', KeyType: 'HASH' }],
    }),
  );
  client.destroy();

  return {
    env,
    async stop() {
      sqs.stop();
      dynamo.close();
      await postgres.stop();
      if (!dataDir) await rm(databaseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
