import { CATEGORIES, formatCents, type Page, type ServiceView } from '@contrata/shared';
import Link from 'next/link';
import { apiGet } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/labels';

type Search = { q?: string; category?: string; cursor?: string };

// Os filtros ficam na URL: dá para compartilhar a página, o botão voltar funciona e a busca não precisa de JavaScript.
export default async function CatalogPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { q, category, cursor } = await searchParams;
  /** Mudar o filtro descarta o cursor, que só faz sentido na lista de onde saiu. */
  const query = (changes: Search) => {
    const entries = Object.entries({ q, category, ...changes }).filter(([, value]) => value) as [string, string][];
    return `?${new URLSearchParams(entries)}`;
  };
  const { items, nextCursor } = await apiGet<Page<ServiceView>>(`/services${query({ cursor })}`);

  return (
    <>
      <section className="hero">
        <h1>Contrate com preço fechado</h1>
        <p>O prestador aceita, o pagamento é processado e você acompanha cada etapa.</p>
        <form role="search">
          <label htmlFor="q" className="sr">
            Buscar serviços
          </label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Pintura, limpeza, site…" maxLength={100} />
          {category && <input type="hidden" name="category" value={category} />}
          <button>Buscar</button>
        </form>
      </section>

      <nav className="filters" aria-label="Categorias">
        <Link href={`/${query({ category: undefined })}`} aria-current={!category}>
          Todas
        </Link>
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/${query({ category: c })}`} aria-current={category === c}>
            {CATEGORY_LABEL[c]}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="empty">
          Nenhum serviço encontrado. <Link href="/">Ver todos</Link>
        </p>
      ) : (
        <ul className="grid">
          {items.map((service) => (
            <li key={service.id}>
              <Link href={`/servicos/${service.id}`} className="card">
                <span className="muted">{CATEGORY_LABEL[service.category]}</span>
                <h2>{service.title}</h2>
                <span className="muted">{service.providerName}</span>
                <strong>{formatCents(service.priceCents)}</strong>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <p>
          <Link href={`/${query({ cursor: nextCursor })}`}>Próxima página</Link>
        </p>
      )}
    </>
  );
}
