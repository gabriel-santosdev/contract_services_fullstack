'use client';
import { useRouter } from 'next/navigation';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function ToggleButton({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const { disabled, error, submit, done } = useSubmit();
  const toggle = () =>
    submit(async () => {
      await send('PATCH', `/services/${id}`, { active: !active });
      router.refresh();
      done();
    });
  return (
    <span>
      <button className="link" disabled={disabled} onClick={toggle}>
        {active ? 'Pausar' : 'Publicar de novo'}
      </button>
      {error && <span role="alert">{error}</span>}
    </span>
  );
}
