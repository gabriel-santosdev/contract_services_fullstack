import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { ChargeResult } from './gateway';

export interface Payment {
  paymentId: string;
  contractId: string;
  attempt: number;
  amountCents: number;
  status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED';
  reason: string | null;
}

export function createPaymentStore(tableName: string, client = DynamoDBDocumentClient.from(new DynamoDBClient())) {
  /** Faz uma escrita condicional. Se a condição falha, alguém chegou antes, e vale o registro dele. */
  const writeOrRead = async (paymentId: string, write: () => Promise<unknown>) => {
    try {
      await write();
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
    const { Item } = await client.send(new GetCommand({ TableName: tableName, Key: { paymentId }, ConsistentRead: true }));
    return Item as Payment;
  };

  return {
    begin: (payment: Omit<Payment, 'status' | 'reason'>) =>
      writeOrRead(payment.paymentId, () =>
        client.send(
          new PutCommand({
            TableName: tableName,
            Item: { ...payment, status: 'PROCESSING', reason: null, createdAt: new Date().toISOString() },
            ConditionExpression: 'attribute_not_exists(paymentId)',
          }),
        ),
      ),
    finish: (paymentId: string, result: ChargeResult) =>
      writeOrRead(paymentId, () =>
        client.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { paymentId },
            UpdateExpression: 'SET #status = :status, reason = :reason, finishedAt = :now',
            ConditionExpression: '#status = :processing',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':status': result.outcome,
              ':reason': result.reason,
              ':now': new Date().toISOString(),
              ':processing': 'PROCESSING',
            },
          }),
        ),
      ),
  };
}
export type PaymentStore = ReturnType<typeof createPaymentStore>;
