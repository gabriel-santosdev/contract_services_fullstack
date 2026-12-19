'use client';
import { CATEGORIES } from '@contrata/shared';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { send } from '@/lib/client';
import { CATEGORY_LABEL } from '@/lib/labels';
import { useSubmit } from '@/lib/use-submit';

export function ServiceForm() {
  const router = useRouter();
  const { pending, disabled, error, submit, done } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { price, ...fields } = Object.fromEntries(new FormData(form));
    void submit(async () => {
      // Arredonda: em ponto flutuante, 19.99 * 100 dá 1998.9999999999998.
      await send('POST', '/services', { ...fields, priceCents: Math.round(Number(price) * 100) });
      form.reset();
      router.refresh();
      done();
    });
  }
  return (
    <form className="stack" onSubmit={onSubmit}>
      <label htmlFor="title">Título</label>
      <input id="title" name="title" required minLength={5} maxLength={120} />
      <label htmlFor="category">Categoria</label>
      <select id="category" name="category">
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABEL[c]}
          </option>
        ))}
      </select>
      <label htmlFor="price">Preço em reais</label>
      <input id="price" name="price" type="number" required min={1} max={1_000_000} step="0.01" inputMode="decimal" />
      <label htmlFor="description">Descrição</label>
      <textarea id="description" name="description" rows={5} required minLength={20} maxLength={2000} />
      {error && <p role="alert">{error}</p>}
      <button disabled={disabled}>{pending ? 'Publicando…' : 'Publicar'}</button>
    </form>
  );
}
