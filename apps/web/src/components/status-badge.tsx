import CancelIcon from '@mui/icons-material/BlockOutlined';
import CheckIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorIcon from '@mui/icons-material/ErrorOutlined';
import PlayIcon from '@mui/icons-material/PlayCircleOutlined';
import ClockIcon from '@mui/icons-material/ScheduleOutlined';
import Chip from '@mui/material/Chip';
import type { ContractStatus } from '@contrata/shared';
import { STATUS } from '@/lib/labels';

// Cor e ícone juntos: quem não distingue as cores ainda reconhece o estado.
const TONE = {
  wait: { color: 'warning', icon: <ClockIcon /> },
  bad: { color: 'error', icon: <ErrorIcon /> },
  progress: { color: 'info', icon: <PlayIcon /> },
  good: { color: 'success', icon: <CheckIcon /> },
  off: { color: 'default', icon: <CancelIcon /> },
} as const;

export function StatusBadge({ status }: { status: ContractStatus }) {
  const { label, tone } = STATUS[status];
  return <Chip label={label} color={TONE[tone].color} icon={TONE[tone].icon} variant="outlined" />;
}
