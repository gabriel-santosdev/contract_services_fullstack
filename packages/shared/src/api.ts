import { z } from 'zod';

export const ROLES = ['CLIENT', 'PROVIDER'] as const;
export type Role = (typeof ROLES)[number];

export const CATEGORIES = ['REFORMAS', 'LIMPEZA', 'TECNOLOGIA', 'DESIGN', 'AULAS'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONTRACT_STATUSES = [
  'REQUESTED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'ACTIVE',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

/** Ações que uma pessoa pode disparar. O resultado do pagamento não está aqui: ele só chega pela fila. */
export const USER_ACTIONS = ['ACCEPT', 'REJECT', 'CANCEL', 'RETRY_PAYMENT', 'COMPLETE'] as const;
export type UserAction = (typeof USER_ACTIONS)[number];

export const loginInput = z.object({
  email: z.email().max(200).toLowerCase(),
  password: z.string().min(8).max(200),
});
export const registerInput = loginInput.extend({
  name: z.string().trim().min(2).max(100),
  role: z.enum(ROLES),
});

export const createServiceInput = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(2000),
  category: z.enum(CATEGORIES),
  priceCents: z.number().int().min(100).max(100_000_000),
});
export const updateServiceInput = z.object({ active: z.boolean() });

export const listServicesQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const createContractInput = z.object({
  serviceId: z.uuid(),
  message: z.string().trim().min(10).max(1000),
});
export const idempotencyKey = z.string().min(8).max(100);

export const transitionInput = z.object({
  action: z.enum(USER_ACTIONS),
  /** A versão que a pessoa estava vendo. Se o contrato já mudou, a API responde 409. */
  expectedVersion: z.number().int().positive(),
});

export interface SessionUser {
  id: string;
  name: string;
  role: Role;
}
export interface ServiceView {
  id: string;
  title: string;
  description: string;
  category: Category;
  priceCents: number;
  active: boolean;
  providerName: string;
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export interface ContractView {
  id: string;
  serviceTitle: string;
  priceCents: number;
  message: string;
  status: ContractStatus;
  version: number;
  clientName: string;
  providerName: string;
  createdAt: string;
  /** Calculado pela API a partir da máquina de estados; assim, a tela nunca repete as regras. */
  availableActions: UserAction[];
}
export interface ContractDetail extends ContractView {
  history: { action: string; toStatus: ContractStatus; actorName: string | null; detail: string | null; at: string }[];
}
export interface ApiError {
  error: { code: string; message: string };
}
