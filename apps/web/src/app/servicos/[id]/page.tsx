import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { formatCents, type ServiceView } from '@contrata/shared';
import { CategoryCover } from '@/components/category';
import Link from '@/components/link';
import { Person } from '@/components/person';
import { SplitLayout } from '@/components/split-layout';
import { apiGet, currentUser } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/labels';
import { RequestForm } from './request-form';

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [service, user] = await Promise.all([
    apiGet<ServiceView>(`/services/${encodeURIComponent(id)}`),
    currentUser(),
  ]);
  const aside = (
    <>
      <Typography color="textSecondary" variant="body2">
        Preço fechado
      </Typography>
      <Typography variant="h2" component="p" sx={{ mb: 2.5 }}>
        {formatCents(service.priceCents)}
      </Typography>
      {user?.role === 'CLIENT' && <RequestForm serviceId={service.id} />}
      {user?.role === 'PROVIDER' && <Alert severity="info">Entre com uma conta de cliente para contratar.</Alert>}
      {!user && (
        <Button component={Link} href="/entrar" variant="contained" size="large" fullWidth>
          Entrar para contratar
        </Button>
      )}
    </>
  );
  return (
    <SplitLayout aside={aside}>
      <Paper sx={{ overflow: 'hidden' }}>
        <CategoryCover category={service.category} height={190} />
        <Box sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Typography color="textSecondary">{CATEGORY_LABEL[service.category]}</Typography>
          <Typography variant="h2" component="h1" sx={{ mt: 0.5, mb: 2.5 }}>
            {service.title}
          </Typography>
          <Person name={service.providerName} caption="Prestador" />
          <Divider sx={{ my: 3 }} />
          <Typography variant="h3" component="h2" sx={{ mb: 1 }}>
            Sobre o serviço
          </Typography>
          <Typography sx={{ maxWidth: '65ch', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
            {service.description}
          </Typography>
        </Box>
      </Paper>
    </SplitLayout>
  );
}
