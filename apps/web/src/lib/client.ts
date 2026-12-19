import type { ApiError } from '@contrata/shared';

export class RequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Escritas feitas pelo navegador. Sempre lança RequestError, com uma mensagem que pode ser mostrada como está. */
export async function send<T = void>(
  method: 'POST' | 'PATCH',
  path: string,
  body: object = {},
  headers: Record<string, string> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch {
    throw new RequestError('NETWORK', 'Sem conexão com o servidor. Tente novamente.');
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as ApiError | null;
    throw new RequestError(
      payload?.error.code ?? 'UNKNOWN',
      payload?.error.message ?? 'Erro inesperado. Tente novamente.',
    );
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
