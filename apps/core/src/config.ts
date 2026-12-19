import { z } from 'zod';

// Falha ao iniciar, e não na primeira requisição. As variáveis PG* e AWS_* são lidas direto pelas bibliotecas pg e AWS SDK.
const schema = z.object({
  PORT: z.coerce.number().default(3001),
  JWT_SECRET: z.string().min(32),
  COOKIE_SECURE: z.stringbool().default(false),
  LOG_LEVEL: z.string().default('info'),
  PAYMENT_REQUESTS_QUEUE_URL: z.url(),
  PAYMENT_RESULTS_QUEUE_URL: z.url(),
});

export type Config = z.infer<typeof schema>;
export const loadConfig = () => schema.parse(process.env);
