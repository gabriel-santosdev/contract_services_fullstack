'use client';
import { useState, useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * Controla "enviando" e erro de uma escrita. Continua "enviando" após o sucesso, até done(), porque a tela pode estar mudando.
 * `disabled` também é verdadeiro até o React assumir a página: um clique antes disso enviaria o formulário
 * do jeito nativo, perderia o pedido e colocaria o conteúdo na URL.
 */
export function useSubmit() {
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erro inesperado.');
      setPending(false);
    }
  }
  return { pending, disabled: pending || !hydrated, error, submit, done: () => setPending(false) };
}
