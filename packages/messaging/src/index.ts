import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SendMessageBatchCommand,
  SQSClient,
  type Message,
} from '@aws-sdk/client-sqs';

// Nenhuma lógica de endereço aqui: localmente, o próprio SDK lê AWS_ENDPOINT_URL_SQS; na AWS, a variável não existe.
export const createSqs = () => new SQSClient({ maxAttempts: 3 });

/** Envia até 10 mensagens (limite do SQS) e devolve os ids aceitos, porque um lote pode falhar em parte. */
export async function sendBatch(
  sqs: SQSClient,
  queueUrl: string,
  messages: { id: string; body: string }[],
): Promise<Set<string>> {
  if (messages.length === 0) return new Set();
  const result = await sqs.send(
    new SendMessageBatchCommand({
      QueueUrl: queueUrl,
      Entries: messages.map((m) => ({ Id: m.id, MessageBody: m.body })),
    }),
  );
  return new Set(result.Successful?.map((s) => s.Id!));
}

/**
 * Recebe um lote e apaga só o que foi processado. Se o processamento falha, a mensagem simplesmente não é apagada:
 * ela reaparece depois do tempo de visibilidade e, passado o maxReceiveCount, o SQS a move para a DLQ.
 */
export async function consumeOnce(
  sqs: SQSClient,
  queueUrl: string,
  handle: (message: Message) => Promise<void>,
  options: { waitSeconds: number; signal?: AbortSignal; onError: (error: unknown, message: Message) => void },
): Promise<number> {
  const { Messages = [] } = await sqs.send(
    new ReceiveMessageCommand({
      QueueUrl: queueUrl,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: options.waitSeconds,
      MessageSystemAttributeNames: ['ApproximateReceiveCount'],
    }),
    { abortSignal: options.signal },
  );
  await Promise.all(
    Messages.map(async (message) => {
      try {
        await handle(message);
        await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: message.ReceiptHandle }));
      } catch (error) {
        options.onError(error, message);
      }
    }),
  );
  return Messages.length;
}
