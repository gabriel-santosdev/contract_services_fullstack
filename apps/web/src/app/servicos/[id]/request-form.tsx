'use client';
import { useRouter } from 'next/navigation';
import { useRef, type FormEvent } from 'react';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function RequestForm({ serviceId }: { serviceId: string }) {
  const router = useRouter();
  const { pending, disabled, error, submit } = useSubmit();
  // Mesmo conteúdo, mesma chave: se a resposta se perder e a pessoa tentar de novo, a API devolve o mesmo contrato.
  // Conteúdo diferente é outro pedido, então ganha outra chave.
  const last = useRef({ message: '', key: '' });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = String(new FormData(event.currentTarget).get('message'));
    if (last.current.message !== message) last.current = { message, key: crypto.randomUUID() };
    const headers = { 'idempotency-key': last.current.key };
    void submit(async () => {
      const { id } = await send<{ id: string }>('POST', '/contracts', { serviceId, message }, headers);
      router.push(`/contratos/${id}`);
    });
  }
  return (
    <form className="stack" onSubmit={onSubmit}>
      <label htmlFor="message">Conte o que você precisa</label>
      <textarea id="message" name="message" rows={4} required minLength={10} maxLength={1000} />
      <p className="muted">A cobrança só acontece se o prestador aceitar.</p>
      {error && <p role="alert">{error}</p>}
      <button disabled={disabled}>{pending ? 'Enviando…' : 'Solicitar contratação'}</button>
    </form>
  );
}
