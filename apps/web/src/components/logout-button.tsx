'use client';
import { useRouter } from 'next/navigation';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function LogoutButton() {
  const router = useRouter();
  const { disabled, submit } = useSubmit();
  const logout = () =>
    submit(async () => {
      await send('POST', '/auth/logout');
      router.push('/');
      router.refresh();
    });
  return (
    <button className="link" disabled={disabled} onClick={logout}>
      Sair
    </button>
  );
}
