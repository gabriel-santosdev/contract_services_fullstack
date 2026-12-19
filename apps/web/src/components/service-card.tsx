import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import { formatCents, type ServiceView } from '@contrata/shared';
import { CategoryCover } from '@/components/category';
import Link from '@/components/link';
import { Person } from '@/components/person';
import { CATEGORY_LABEL } from '@/lib/labels';

export function ServiceCard({ service }: { service: ServiceView }) {
  return (
    <Card component="li">
      <CardActionArea
        component={Link}
        href={`/servicos/${service.id}`}
        sx={{
          height: '100%',
          display: 'grid',
          gridTemplate: '120px 1fr / minmax(0, 1fr)',
          alignItems: 'stretch',
          justifyItems: 'stretch',
        }}
      >
        <CategoryCover category={service.category} height={120} />
        <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography variant="body2" color="textSecondary">
            {CATEGORY_LABEL[service.category]}
          </Typography>
          <Typography variant="h3">{service.title}</Typography>
          <Box
            sx={{ mt: 'auto', pt: 2, display: 'flex', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Person name={service.providerName} />
            <Typography sx={{ fontWeight: 800, fontSize: '1.15rem', whiteSpace: 'nowrap' }}>
              {formatCents(service.priceCents)}
            </Typography>
          </Box>
        </Box>
      </CardActionArea>
    </Card>
  );
}
