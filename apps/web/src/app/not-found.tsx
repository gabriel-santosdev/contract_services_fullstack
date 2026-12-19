import Button from '@mui/material/Button';
import { EmptyState } from '@/components/empty-state';
import Link from '@/components/link';

export default function NotFound() {
  const action = (
    <Button component={Link} href="/" variant="contained">
      Ver serviços
    </Button>
  );
  return (
    <EmptyState title="Não encontramos esta página" titleAs="h1" action={action}>
      O endereço pode estar errado ou o serviço foi pausado.
    </EmptyState>
  );
}
