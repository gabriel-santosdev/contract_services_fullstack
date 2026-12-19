'use client';
import Button from '@mui/material/Button';
import { EmptyState } from '@/components/empty-state';

export default function ErrorPage({ reset }: { reset: () => void }) {
  const action = (
    <Button variant="contained" onClick={reset}>
      Tentar de novo
    </Button>
  );
  return (
    <EmptyState title="Não foi possível carregar a página" titleAs="h1" action={action}>
      O servidor não respondeu como esperado.
    </EmptyState>
  );
}
