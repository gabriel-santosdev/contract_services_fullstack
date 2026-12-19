import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { formatCents, type ServiceView } from '@contrata/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CategoryCover } from '@/components/category';
import { EmptyState } from '@/components/empty-state';
import { apiGet, currentUser } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/labels';
import { PublishDialog } from './publish-dialog';
import { ServiceSwitch } from './service-switch';

export const metadata: Metadata = { title: 'Meus serviços' };

export default async function MyServicesPage() {
  const user = await currentUser();
  if (!user) redirect('/entrar');
  if (user.role !== 'PROVIDER') redirect('/');
  const services = await apiGet<ServiceView[]>('/services/mine');
  return (
    <>
      <Box sx={{ mb: 3, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h2" component="h1">
          Meus serviços
        </Typography>
        <PublishDialog />
      </Box>
      {services.length === 0 && (
        <EmptyState title="Você ainda não publicou nenhum serviço">
          Publique o primeiro para começar a receber pedidos.
        </EmptyState>
      )}
      <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {services.map((service) => (
          <Card key={service.id} component="li" sx={{ display: 'grid', gridTemplateColumns: '88px minmax(0, 1fr)' }}>
            <Box sx={{ opacity: service.active ? 1 : 0.45 }}>
              <CategoryCover category={service.category} height={88} />
            </Box>
            <Box
              sx={{
                p: 2,
                display: 'grid',
                gridTemplateColumns: { sm: 'minmax(0, 1fr) auto 150px' },
                columnGap: 3,
                rowGap: 0.5,
                alignItems: 'center',
              }}
            >
              <div>
                <Typography sx={{ fontWeight: 700 }}>{service.title}</Typography>
                <Typography variant="body2" color="textSecondary">
                  {CATEGORY_LABEL[service.category]}
                </Typography>
              </div>
              <Typography sx={{ fontWeight: 750 }}>{formatCents(service.priceCents)}</Typography>
              <ServiceSwitch id={service.id} active={service.active} title={service.title} />
            </Box>
          </Card>
        ))}
      </Stack>
    </>
  );
}
