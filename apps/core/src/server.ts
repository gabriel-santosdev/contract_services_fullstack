import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db';

async function main() {
  const config = loadConfig();
  const db = createDb();
  const app = buildApp(config, db);
  await app.listen({ port: config.PORT, host: '0.0.0.0' });

  // O ECS manda SIGTERM antes de trocar uma instância: termina as requisições em andamento e só então sai.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, async () => {
      await app.close();
      await db.destroy();
      process.exit(0);
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
