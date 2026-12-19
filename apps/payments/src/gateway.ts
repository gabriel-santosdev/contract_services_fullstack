export interface ChargeRequest {
  /** Repetir a mesma chave deve devolver a mesma cobrança, nunca criar outra. Gateways reais oferecem isso. */
  idempotencyKey: string;
  amountCents: number;
  attempt: number;
}
export type ChargeResult = { outcome: 'SUCCEEDED'; reason: null } | { outcome: 'FAILED'; reason: string };

/** É uma interface porque a segunda implementação é certa: o dia em que um gateway real substituir o simulado. */
export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeResult>;
}

/** SIMULADO. Nenhum dinheiro circula. Valores terminados em 13 centavos são recusados na primeira tentativa, para demonstrar a repetição. */
export const simulatedGateway: PaymentGateway = {
  async charge({ amountCents, attempt }) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return amountCents % 100 === 13 && attempt === 1
      ? { outcome: 'FAILED', reason: 'Cartão recusado pelo emissor (simulado).' }
      : { outcome: 'SUCCEEDED', reason: null };
  },
};
