import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ContractView, Page } from '@contrata/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { EmptyState } from '@/components/empty-state';
import Link from '@/components/link';
import { apiGet, currentUser } from '@/lib/api';
import { ContractCard } from './contract-card';

export const metadata: Metadata = { title: 'Contratos' };

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const user = await currentUser();
  if (!user) redirect('/entrar');
  const isClient = user.role === 'CLIENT';
  const { cursor } = await searchParams;
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  const { items, nextCursor } = await apiGet<Page<ContractView>>(`/contracts${query}`);

  const empty = isClient ? (
    <EmptyState
      title="Você ainda não contratou nada"
      action={
        <Button component={Link} href="/" variant="contained">
          Ver serviços
        </Button>
      }
    >
      Quando contratar, você acompanha cada etapa por aqui.
    </EmptyState>
  ) : (
    <EmptyState title="Nenhum pedido por enquanto">
      Quando um cliente solicitar um serviço seu, ele aparece aqui.
    </EmptyState>
  );
  return (
    <>
      <Typography variant="h2" component="h1" sx={{ mb: 3 }}>
        {isClient ? 'Serviços que contratei' : 'Pedidos recebidos'}
      </Typography>
      {items.length === 0 && empty}
      <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {items.map((contract) => (
          <ContractCard
            key={contract.id}
            contract={contract}
            otherParty={isClient ? contract.providerName : contract.clientName}
          />
        ))}
      </Stack>
      {nextCursor && (
        <Box sx={{ mt: 4, textAlign: 'center' }}>
          <Button component={Link} href={`/contratos?cursor=${nextCursor}`} variant="outlined" size="large">
            Próxima página
          </Button>
        </Box>
      )}
    </>
  );
}
