import { formatCents, type ContractDetail } from '@contrata/shared';
import Link from 'next/link';
import { StatusBadge } from '@/components/status-badge';
import { apiGet } from '@/lib/api';
import { HISTORY_LABEL } from '@/lib/labels';
import { ContractActions } from './contract-actions';

// Fuso fixo: o servidor roda em UTC e mostraria a hora errada.
const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contract = await apiGet<ContractDetail>(`/contracts/${encodeURIComponent(id)}`);
  return (
    <div className="split">
      <article>
        <Link href="/contratos">Todos os contratos</Link>
        <h1>{contract.serviceTitle}</h1>
        <p className="prose">{contract.message}</p>
        <h2>Histórico</h2>
        <ol className="timeline">
          {contract.history.map((event, index) => (
            <li key={index}>
              <strong>{HISTORY_LABEL[event.action] ?? event.action}</strong>
              {event.detail && <span>{event.detail}</span>}
              <span className="muted">
                {event.actorName ?? 'Sistema de pagamentos'}, {dateTime.format(new Date(event.at))}
              </span>
            </li>
          ))}
        </ol>
      </article>
      <aside className="panel">
        <StatusBadge status={contract.status} />
        <p className="price">{formatCents(contract.priceCents)}</p>
        <p className="muted">
          Cliente: {contract.clientName}
          <br />
          Prestador: {contract.providerName}
        </p>
        <ContractActions contract={contract} />
      </aside>
    </div>
  );
}
