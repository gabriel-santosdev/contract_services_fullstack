import type { ContractStatus, Role, UserAction } from '@contrata/shared';
import { AppError } from '../errors';

export type Action = UserAction | 'PAYMENT_SUCCEEDED' | 'PAYMENT_FAILED';
export type Actor = Role | 'SYSTEM';

/**
 * A vida inteira de um contrato em uma tabela. São só dados: não há banco nem HTTP aqui.
 * O que falta também é decisão: PAYMENT_PENDING não tem CANCEL, porque a cobrança pode já estar acontecendo
 * e o cliente acabaria pagando por um contrato cancelado.
 */
const TRANSITIONS: Record<ContractStatus, Partial<Record<Action, { to: ContractStatus; by: Actor }>>> = {
  REQUESTED: {
    ACCEPT: { to: 'PAYMENT_PENDING', by: 'PROVIDER' },
    REJECT: { to: 'REJECTED', by: 'PROVIDER' },
    CANCEL: { to: 'CANCELLED', by: 'CLIENT' },
  },
  PAYMENT_PENDING: {
    PAYMENT_SUCCEEDED: { to: 'ACTIVE', by: 'SYSTEM' },
    PAYMENT_FAILED: { to: 'PAYMENT_FAILED', by: 'SYSTEM' },
  },
  PAYMENT_FAILED: {
    RETRY_PAYMENT: { to: 'PAYMENT_PENDING', by: 'CLIENT' },
    CANCEL: { to: 'CANCELLED', by: 'CLIENT' },
  },
  ACTIVE: { COMPLETE: { to: 'COMPLETED', by: 'CLIENT' } },
  COMPLETED: {},
  REJECTED: {},
  CANCELLED: {},
};

export function nextStatus(from: ContractStatus, action: Action, actor: Actor): ContractStatus {
  const transition = TRANSITIONS[from][action];
  if (!transition) {
    throw new AppError(409, 'INVALID_TRANSITION', 'Essa ação não é possível no estado atual do contrato.');
  }
  if (transition.by !== actor) {
    throw new AppError(403, 'FORBIDDEN_ACTION', 'Essa ação cabe à outra parte do contrato.');
  }
  return transition.to;
}

export function availableActions(status: ContractStatus, role: Role): UserAction[] {
  return Object.entries(TRANSITIONS[status])
    .filter(([, transition]) => transition.by === role)
    .map(([action]) => action as UserAction);
}
