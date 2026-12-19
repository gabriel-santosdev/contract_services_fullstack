import type { SessionUser } from '@contrata/shared';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

// Só no servidor (next/headers não existe no navegador). Chama a API direto, repassando a sessão do visitante.
async function request(path: string) {
  const session = (await cookies()).get('session');
  return fetch(`${process.env.API_URL ?? 'http://127.0.0.1:3001'}/api${path}`, {
    headers: session ? { cookie: `session=${session.value}` } : {},
    cache: 'no-store',
    signal: AbortSignal.timeout(5_000),
  });
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await request(path);
  if (response.status === 401) redirect('/entrar');
  if (response.status === 404 || response.status === 400) notFound(); // 400 aqui é um id ou filtro malformado na URL
  if (!response.ok) throw new Error(`API answered ${response.status} for ${path}`);
  return response.json() as Promise<T>;
}

/** cache(): o layout e a página pedem o usuário na mesma renderização, e sai uma requisição só. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const response = await request('/auth/me');
  return response.ok ? ((await response.json()) as SessionUser) : null;
});
