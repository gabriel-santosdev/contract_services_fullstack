import { formatCents, type ServiceView } from '@contrata/shared';
import Link from 'next/link';
import { apiGet, currentUser } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/labels';
import { RequestForm } from './request-form';

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [service, user] = await Promise.all([
    apiGet<ServiceView>(`/services/${encodeURIComponent(id)}`),
    currentUser(),
  ]);
  return (
    <div className="split">
      <article>
        <span className="muted">{CATEGORY_LABEL[service.category]}</span>
        <h1>{service.title}</h1>
        <p className="prose">{service.description}</p>
        <p className="muted">Por {service.providerName}</p>
      </article>
      <aside className="panel">
        <p className="price">{formatCents(service.priceCents)}</p>
        {user?.role === 'CLIENT' && <RequestForm serviceId={service.id} />}
        {user?.role === 'PROVIDER' && <p>Entre com uma conta de cliente para contratar.</p>}
        {!user && (
          <Link className="button" href="/entrar">
            Entrar para contratar
          </Link>
        )}
      </aside>
    </div>
  );
}
