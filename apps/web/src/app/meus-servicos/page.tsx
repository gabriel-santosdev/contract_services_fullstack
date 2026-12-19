import { formatCents, type ServiceView } from '@contrata/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { apiGet, currentUser } from '@/lib/api';
import { ServiceForm } from './service-form';
import { ToggleButton } from './toggle-button';

export const metadata: Metadata = { title: 'Meus serviços' };

export default async function MyServicesPage() {
  const user = await currentUser();
  if (!user) redirect('/entrar');
  if (user.role !== 'PROVIDER') redirect('/');
  const services = await apiGet<ServiceView[]>('/services/mine');
  return (
    <div className="split">
      <section>
        <h1>Meus serviços</h1>
        {services.length === 0 && <p className="empty">Você ainda não publicou nenhum serviço.</p>}
        <ul className="rows">
          {services.map((service) => (
            <li key={service.id}>
              <div>
                <span>
                  <strong>{service.title}</strong>
                  <span className="muted">{service.active ? 'Publicado' : 'Pausado'}</span>
                </span>
                <span>{formatCents(service.priceCents)}</span>
                <ToggleButton id={service.id} active={service.active} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <aside className="panel">
        <h2>Publicar serviço</h2>
        <ServiceForm />
      </aside>
    </div>
  );
}
