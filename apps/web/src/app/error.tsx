'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="narrow">
      <h1>Não foi possível carregar a página</h1>
      <p>O servidor não respondeu como esperado. Tente carregar de novo.</p>
      <button onClick={reset}>Tentar de novo</button>
    </section>
  );
}
