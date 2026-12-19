import { z } from 'zod';

/**
 * Mensagens que cruzam a fronteira entre os serviços. Os dois lados validam com o mesmo esquema em tempo de execução.
 * Regra de evolução: só acrescentar campo opcional; mudança incompatível vira um novo `type`.
 */
const envelope = {
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  /** Nasce na requisição HTTP e é copiado para toda mensagem e linha de log que ela provoca. */
  correlationId: z.string(),
};

export const paymentRequested = z.object({
  ...envelope,
  type: z.literal('payment.requested'),
  data: z.object({
    contractId: z.uuid(),
    /** Cresce a cada nova tentativa. contractId + attempt identifica uma cobrança. */
    attempt: z.number().int().positive(),
    amountCents: z.number().int().positive(),
  }),
});
export type PaymentRequested = z.infer<typeof paymentRequested>;

export const paymentResult = z.object({
  ...envelope,
  type: z.literal('payment.result'),
  data: z.object({
    contractId: z.uuid(),
    attempt: z.number().int().positive(),
    outcome: z.enum(['SUCCEEDED', 'FAILED']),
    reason: z.string().nullable(),
  }),
});
export type PaymentResult = z.infer<typeof paymentResult>;
