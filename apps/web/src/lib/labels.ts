import type { Category, ContractStatus, UserAction } from '@contrata/shared';

// Record<União, …>: um estado novo no pacote compartilhado quebra o build aqui até ganhar um rótulo.
export const CATEGORY_LABEL: Record<Category, string> = {
  REFORMAS: 'Reformas',
  LIMPEZA: 'Limpeza',
  TECNOLOGIA: 'Tecnologia',
  DESIGN: 'Design',
  AULAS: 'Aulas',
};
export const STATUS: Record<ContractStatus, { label: string; tone: 'wait' | 'bad' | 'progress' | 'good' | 'off' }> = {
  REQUESTED: { label: 'Aguardando prestador', tone: 'wait' },
  PAYMENT_PENDING: { label: 'Processando pagamento', tone: 'wait' },
  PAYMENT_FAILED: { label: 'Pagamento recusado', tone: 'bad' },
  ACTIVE: { label: 'Em andamento', tone: 'progress' },
  COMPLETED: { label: 'Concluído', tone: 'good' },
  REJECTED: { label: 'Recusado', tone: 'off' },
  CANCELLED: { label: 'Cancelado', tone: 'off' },
};
export const ACTION_LABEL: Record<UserAction, string> = {
  ACCEPT: 'Aceitar pedido',
  REJECT: 'Recusar pedido',
  CANCEL: 'Cancelar pedido',
  RETRY_PAYMENT: 'Tentar pagamento de novo',
  COMPLETE: 'Confirmar conclusão',
};
export const HISTORY_LABEL: Record<string, string> = {
  REQUEST: 'Pedido enviado',
  ACCEPT: 'Pedido aceito, cobrança iniciada',
  REJECT: 'Pedido recusado',
  CANCEL: 'Pedido cancelado',
  RETRY_PAYMENT: 'Nova tentativa de pagamento',
  COMPLETE: 'Serviço concluído',
  PAYMENT_SUCCEEDED: 'Pagamento aprovado',
  PAYMENT_FAILED: 'Pagamento recusado',
};
