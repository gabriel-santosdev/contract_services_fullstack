// Um comando para o sistema inteiro: infraestrutura + API + worker + pagamentos + web.
// Com --built, roda os pacotes de produção em vez do código-fonte (exige `npm run build` antes); os testes E2E usam isso.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startLocalCloud } from './local-cloud.mjs';

const built = process.argv.includes('--built');
const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
// Portas e banco próprios para os testes: eles rodam sem parar o `npm run dev` nem mexer nos seus dados.
const { web, api, ...ports } = built
  ? { web: 3100, api: 3101, postgres: 54429, sqs: 9424, dynamo: 8109 }
  : { web: 3000, api: 3001, postgres: 54329, sqs: 9324, dynamo: 8009 };
const cloud = await startLocalCloud({ dataDir: `${root}.local/${built ? 'postgres-e2e' : 'postgres'}`, ports });
const env = { ...process.env, ...cloud.env, PORT: String(api), API_URL: `http://127.0.0.1:${api}` };

const core = (name) => (built ? [`apps/core/dist/${name}.js`] : ['--import', 'tsx', `apps/core/src/${name}.ts`]);
const run = (args, cwd = root) => spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
const finish = (child) =>
  new Promise((resolve, reject) => child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`)))));

const children = [];
let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  await cloud.stop();
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  await finish(run(core('migrate')));
  await finish(run(['--import', 'tsx', 'apps/core/src/seed.ts']));
} catch (error) {
  console.error(error);
  await stop(1);
}

children.push(
  run(core('server')),
  run(core('worker')),
  run(['--import', 'tsx', 'apps/payments/src/local.ts']),
  run([require.resolve('next/dist/bin/next'), built ? 'start' : 'dev', '--port', String(web)], `${root}apps/web`),
);
// Ambiente pela metade confunde: se uma parte morre, tudo para.
for (const child of children) child.on('exit', (code) => stop(code ?? 1));
