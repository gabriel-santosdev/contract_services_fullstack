// SQS mínimo para uso local: fala o protocolo JSON do SDK real, com tempo de visibilidade, espera longa e DLQ.
// Existe para o projeto rodar sem Docker. NÃO emula permissões (IAM), cotas nem filas FIFO.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const md5 = (text) => createHash('md5').update(text).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startSqs({ port, visibilityMs = 5_000, maxReceiveCount = 3 }) {
  const queues = new Map();
  const queue = (url) => {
    const name = url.split('/').pop();
    if (!queues.has(name)) queues.set(name, []);
    return { name, messages: queues.get(name) };
  };
  const push = (url, body) => {
    const message = { id: randomUUID(), body, visibleAt: 0, receives: 0, receipt: null };
    queue(url).messages.push(message);
    return { MessageId: message.id, MD5OfMessageBody: md5(body) };
  };
  const take = (url, max) => {
    const { name, messages } = queue(url);
    const taken = [];
    for (const message of [...messages]) {
      if (taken.length === max) break;
      if (message.visibleAt > Date.now()) continue;
      if (!name.endsWith('-dlq') && message.receives >= maxReceiveCount) {
        messages.splice(messages.indexOf(message), 1);
        push(`${name}-dlq`, message.body);
        continue;
      }
      message.receives++;
      message.visibleAt = Date.now() + visibilityMs;
      message.receipt = randomUUID();
      taken.push(message);
    }
    return taken;
  };

  const actions = {
    SendMessageBatch: ({ QueueUrl, Entries }) => ({
      Successful: Entries.map((entry) => ({ Id: entry.Id, ...push(QueueUrl, entry.MessageBody) })),
      Failed: [],
    }),
    async ReceiveMessage({ QueueUrl, MaxNumberOfMessages = 1, WaitTimeSeconds = 0 }, closed) {
      const deadline = Date.now() + WaitTimeSeconds * 1000;
      let taken = take(QueueUrl, MaxNumberOfMessages);
      while (taken.length === 0 && Date.now() < deadline && !closed()) {
        await sleep(50);
        if (!closed()) taken = take(QueueUrl, MaxNumberOfMessages);
      }
      return {
        Messages: taken.map((m) => ({
          MessageId: m.id,
          ReceiptHandle: m.receipt,
          Body: m.body,
          MD5OfBody: md5(m.body),
          Attributes: { ApproximateReceiveCount: String(m.receives) },
        })),
      };
    },
    DeleteMessage({ QueueUrl, ReceiptHandle }) {
      const { messages } = queue(QueueUrl);
      const index = messages.findIndex((m) => m.receipt === ReceiptHandle);
      if (index >= 0) messages.splice(index, 1);
      return {};
    },
  };

  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const action = actions[String(req.headers['x-amz-target']).split('.').pop()];
    res.setHeader('content-type', 'application/x-amz-json-1.0');
    if (!action) {
      res.statusCode = 400;
      res.end(JSON.stringify({ __type: 'InvalidAction', message: 'Not supported by the local emulator' }));
      return;
    }
    res.end(JSON.stringify(await action(JSON.parse(raw), () => res.destroyed)));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
