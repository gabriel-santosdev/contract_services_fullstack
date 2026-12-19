import BackIcon from '@mui/icons-material/ArrowBackOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { formatCents, type ContractDetail } from '@contrata/shared';
import Link from '@/components/link';
import { Person } from '@/components/person';
import { SplitLayout } from '@/components/split-layout';
import { StatusBadge } from '@/components/status-badge';
import { apiGet } from '@/lib/api';
import { ContractActions } from './contract-actions';
import { ContractHistory } from './contract-history';
import { ContractProgress } from './contract-progress';

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contract = await apiGet<ContractDetail>(`/contracts/${encodeURIComponent(id)}`);
  const aside = (
    <>
      <StatusBadge status={contract.status} />
      <Typography variant="h2" component="p" sx={{ mt: 2 }}>
        {formatCents(contract.priceCents)}
      </Typography>
      <ContractActions contract={contract} />
      <Divider sx={{ my: 3 }} />
      <Stack spacing={2}>
        <Person name={contract.clientName} caption="Cliente" />
        <Person name={contract.providerName} caption="Prestador" />
      </Stack>
    </>
  );
  return (
    <>
      <Button component={Link} href="/contratos" startIcon={<BackIcon />} sx={{ mb: 2 }}>
        Todos os contratos
      </Button>
      <SplitLayout aside={aside} asideFirst>
        <Paper sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Typography variant="h2" component="h1">
            {contract.serviceTitle}
          </Typography>
          <Box sx={{ my: 4 }}>
            <ContractProgress status={contract.status} />
          </Box>
          <Typography variant="h3" component="h2">
            Pedido
          </Typography>
          <Typography sx={{ mt: 1, maxWidth: '65ch', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
            {contract.message}
          </Typography>
          <Divider sx={{ my: 4 }} />
          <Typography variant="h3" component="h2" sx={{ mb: 2.5 }}>
            Histórico
          </Typography>
          <ContractHistory history={contract.history} />
        </Paper>
      </SplitLayout>
    </>
  );
}
