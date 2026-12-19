import { formatCents, type ContractView, type Page } from '@contrata/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StatusBadge } from '@/components/status-badge';
import { apiGet, currentUser } from '@/lib/api';

export const metadata: Metadata = { title: 'Contratos' };

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const user = await currentUser();
  if (!user) redirect('/entrar');
  const isClient = user.role === 'CLIENT';
  const { cursor } = await searchParams;
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  const { items, nextCursor } = await apiGet<Page<ContractView>>(`/contracts${query}`);
  return (
    <>
      <h1>{isClient ? 'Serviços que contratei' : 'Pedidos recebidos'}</h1>
      {items.length === 0 && (
        <p className="empty">
          {isClient ? (
            <>
              Você ainda não contratou nada. <Link href="/">Ver serviços</Link>
            </>
          ) : (
            'Nenhum pedido por enquanto. Quando um cliente solicitar um serviço seu, ele aparece aqui.'
          )}
        </p>
      )}
      <ul className="rows">
        {items.map((contract) => (
          <li key={contract.id}>
            <Link href={`/contratos/${contract.id}`}>
              <span>
                <strong>{contract.serviceTitle}</strong>
                <span className="muted">{isClient ? contract.providerName : contract.clientName}</span>
              </span>
              <span>{formatCents(contract.priceCents)}</span>
              <StatusBadge status={contract.status} />
            </Link>
          </li>
        ))}
      </ul>
      {nextCursor && (
        <p>
          <Link href={`/contratos?cursor=${nextCursor}`}>Próxima página</Link>
        </p>
      )}
    </>
  );
}
