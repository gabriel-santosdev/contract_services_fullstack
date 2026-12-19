import { Migrator } from 'kysely/migration';
import { createDb } from './db';
import { migrations } from './migrations';

// Programa separado, fora do início da API: com N instâncias subindo juntas, um passo do deploy roda isto uma vez só.
async function main() {
  const db = createDb();
  const { error, results } = await new Migrator({
    db,
    provider: { getMigrations: async () => migrations },
  }).migrateToLatest();
  for (const r of results ?? []) console.log(`migration ${r.migrationName}: ${r.status}`);
  await db.destroy();
  if (error) throw error;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
