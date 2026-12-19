import { availableActions, nextStatus } from './contract-rules';

const failsWith = (code: string) => expect.objectContaining({ code });

describe('regras do contrato', () => {
  it('segue o caminho feliz', () => {
    expect(nextStatus('REQUESTED', 'ACCEPT', 'PROVIDER')).toBe('PAYMENT_PENDING');
    expect(nextStatus('PAYMENT_PENDING', 'PAYMENT_SUCCEEDED', 'SYSTEM')).toBe('ACTIVE');
    expect(nextStatus('ACTIVE', 'COMPLETE', 'CLIENT')).toBe('COMPLETED');
  });

  it('não deixa o cliente aceitar no lugar do prestador', () => {
    expect(() => nextStatus('REQUESTED', 'ACCEPT', 'CLIENT')).toThrow(failsWith('FORBIDDEN_ACTION'));
  });

  it('não oferece ação a ninguém enquanto a cobrança está em andamento', () => {
    expect(availableActions('PAYMENT_PENDING', 'CLIENT')).toEqual([]);
    expect(availableActions('PAYMENT_PENDING', 'PROVIDER')).toEqual([]);
    expect(() => nextStatus('PAYMENT_PENDING', 'CANCEL', 'CLIENT')).toThrow(failsWith('INVALID_TRANSITION'));
  });

  it.each(['COMPLETED', 'REJECTED', 'CANCELLED'] as const)('%s é um estado final', (status) => {
    expect([...availableActions(status, 'CLIENT'), ...availableActions(status, 'PROVIDER')]).toEqual([]);
  });

  it('oferece nova tentativa e cancelamento ao cliente após um pagamento recusado', () => {
    expect(availableActions('PAYMENT_FAILED', 'CLIENT')).toEqual(['RETRY_PAYMENT', 'CANCEL']);
  });
});
