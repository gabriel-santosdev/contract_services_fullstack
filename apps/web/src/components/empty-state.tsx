import InboxIcon from '@mui/icons-material/InboxOutlined';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

type Props = { title: string; titleAs?: 'h1' | 'p'; children: ReactNode; action?: ReactNode };

export function EmptyState({ title, titleAs = 'p', children, action }: Props) {
  return (
    <Paper sx={{ p: { xs: 4, sm: 7 }, textAlign: 'center' }}>
      <InboxIcon aria-hidden sx={{ fontSize: 48, color: 'text.secondary' }} />
      <Typography variant="h3" component={titleAs} sx={{ mt: 1 }}>
        {title}
      </Typography>
      <Typography color="textSecondary" sx={{ mt: 1, mb: action ? 3 : 0 }}>
        {children}
      </Typography>
      {action}
    </Paper>
  );
}
