import type { ContractStatus } from '@contrata/shared';
import { STATUS } from '@/lib/labels';

export function StatusBadge({ status }: { status: ContractStatus }) {
  return <span className={`badge ${STATUS[status].tone}`}>{STATUS[status].label}</span>;
}
