'use client';
import type { ContractView, UserAction } from '@contrata/shared';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { RequestError, send } from '@/lib/client';
import { ACTION_LABEL } from '@/lib/labels';
import { useSubmit } from '@/lib/use-submit';

const SECONDARY: UserAction[] = ['REJECT', 'CANCEL'];
const POLL_MS = 1_500;

export function ContractActions({ contract }: { contract: ContractView }) {
  const router = useRouter();
  const { disabled, error, submit, done } = useSubmit();
  const charging = contract.status === 'PAYMENT_PENDING';

  // O pagamento termina em outro serviço, então a página pergunta de novo até o estado mudar.
  useEffect(() => {
    if (!charging) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [charging, router]);

  const act = (action: UserAction) =>
    submit(async () => {
      try {
        await send('POST', `/contracts/${contract.id}/transitions`, { action, expectedVersion: contract.version });
      } catch (cause) {
        // A outra parte agiu primeiro: carrega o estado atual e mantém a explicação ao lado.
        if (cause instanceof RequestError && cause.code === 'STALE_VERSION') router.refresh();
        throw cause;
      }
      router.refresh();
      done();
    });

  return (
    <div className="stack">
      {charging && <p role="status">Estamos confirmando o pagamento. Esta página se atualiza sozinha.</p>}
      {contract.availableActions.map((action) => (
        <button
          key={action}
          className={SECONDARY.includes(action) ? 'secondary' : undefined}
          disabled={disabled}
          onClick={() => act(action)}
        >
          {ACTION_LABEL[action]}
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
