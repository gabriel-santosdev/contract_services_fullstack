import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoutButton } from '@/components/logout-button';
import { currentUser } from '@/lib/api';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Contrata', template: '%s | Contrata' },
  description: 'Contrate serviços com preço fechado e acompanhe cada etapa.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            Contrata
          </Link>
          <nav aria-label="Principal">
            <Link href="/">Serviços</Link>
            {user?.role === 'PROVIDER' && <Link href="/meus-servicos">Meus serviços</Link>}
            {user && <Link href="/contratos">Contratos</Link>}
            {user ? <LogoutButton /> : <Link href="/entrar">Entrar</Link>}
          </nav>
        </header>
        <main>{children}</main>
        <footer>Projeto de estudo. Pagamentos são simulados e nenhum valor é cobrado.</footer>
      </body>
    </html>
  );
}
