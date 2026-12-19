import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import { formatCents, type ContractView } from '@contrata/shared';
import Link from '@/components/link';
import { PersonAvatar } from '@/components/person';
import { StatusBadge } from '@/components/status-badge';
import { formatDate } from '@/lib/dates';

export function ContractCard({ contract, otherParty }: { contract: ContractView; otherParty: string }) {
  return (
    <Card component="li">
      <CardActionArea
        component={Link}
        href={`/contratos/${contract.id}`}
        sx={{
          p: 2,
          display: 'grid',
          gridTemplateColumns: { xs: 'auto minmax(0, 1fr)', md: 'auto minmax(0, 1fr) 130px 230px' },
          columnGap: 2,
          rowGap: 1,
          alignItems: 'center',
        }}
      >
        <PersonAvatar name={otherParty} size={44} />
        <div>
          <Typography sx={{ fontWeight: 700 }}>{contract.serviceTitle}</Typography>
          <Typography variant="body2" color="textSecondary">
            {otherParty}, {formatDate(contract.createdAt)}
          </Typography>
        </div>
        <Typography sx={{ fontWeight: 750, gridColumn: { xs: 2, md: 'auto' }, textAlign: { md: 'right' } }}>
          {formatCents(contract.priceCents)}
        </Typography>
        <Box sx={{ gridColumn: { xs: 2, md: 'auto' }, justifySelf: { md: 'end' } }}>
          <StatusBadge status={contract.status} />
        </Box>
      </CardActionArea>
    </Card>
  );
}
