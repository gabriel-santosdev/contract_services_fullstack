import path from 'node:path';
import type { NextConfig } from 'next';

const root = path.join(__dirname, '../..');
// O endereço é gravado no build. Na AWS quem separa /api é o balanceador, então a porta 3101 só serve aos testes E2E.
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${process.env.NODE_ENV === 'production' ? 3101 : 3001}`;

const config: NextConfig = {
  transpilePackages: ['@contrata/shared'],
  turbopack: { root },
  outputFileTracingRoot: root,
  // Só no build do Docker: no Windows, exige permissão para criar links simbólicos.
  output: process.env.NEXT_STANDALONE ? 'standalone' : undefined,
  poweredByHeader: false,
  // Na sua máquina, isto faz o papel do balanceador: páginas e /api saem do mesmo endereço, e o cookie funciona sem CORS.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default config;
