// Uso: node scripts/with-local-cloud.mjs <comando...>  — roda o comando em um ambiente descartável.
import { spawn } from 'node:child_process';
import { startLocalCloud } from './local-cloud.mjs';

const cloud = await startLocalCloud();
const code = await new Promise((resolve) => {
  const child = spawn(process.argv.slice(2).join(' '), {
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, ...cloud.env, LOG_LEVEL: 'silent' },
  });
  child.on('exit', (exitCode) => resolve(exitCode ?? 1));
});
await cloud.stop();
process.exit(code);
