import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/api';
import { AuthForm } from './auth-form';

export const metadata: Metadata = { title: 'Entrar' };

export default async function SignInPage() {
  if (await currentUser()) redirect('/contratos');
  return (
    <section className="narrow">
      <AuthForm />
      <p className="muted">Contas de teste: cliente@demo.dev e prestador@demo.dev, senha demo12345.</p>
    </section>
  );
}
