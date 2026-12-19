import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ContractDetail } from '@contrata/shared';
import { formatDateTime } from '@/lib/dates';
import { HISTORY_LABEL } from '@/lib/labels';

export function ContractHistory({ history }: { history: ContractDetail['history'] }) {
  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {history.map((event, index) => (
        <Box
          key={index}
          component="li"
          sx={{
            position: 'relative',
            ml: '5px',
            pl: 3,
            pb: 3,
            borderLeft: '2px solid',
            borderColor: 'divider',
            '&:last-child': { pb: 0, borderColor: 'transparent' },
            '&::before': {
              content: '""',
              position: 'absolute',
              left: -7,
              top: 6,
              width: 12,
              height: 12,
              borderRadius: '50%',
              bgcolor: event.toStatus === 'PAYMENT_FAILED' ? 'error.main' : 'primary.main',
            },
          }}
        >
          <Typography sx={{ fontWeight: 650 }}>{HISTORY_LABEL[event.action] ?? event.action}</Typography>
          {event.detail && <Typography variant="body2">{event.detail}</Typography>}
          <Typography variant="body2" color="textSecondary">
            {event.actorName ?? 'Sistema de pagamentos'}, {formatDateTime(event.at)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
