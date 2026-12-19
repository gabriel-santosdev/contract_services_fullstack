'use client';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useRouter } from 'next/navigation';
import { useRef, type FormEvent } from 'react';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function RequestForm({ serviceId }: { serviceId: string }) {
  const router = useRouter();
  const { pending, disabled, error, submit } = useSubmit();
  // Mesmo conteúdo, mesma chave: se a resposta se perder e a pessoa tentar de novo, a API devolve o mesmo contrato.
  // Conteúdo diferente é outro pedido, então ganha outra chave.
  const last = useRef({ message: '', key: '' });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = String(new FormData(event.currentTarget).get('message'));
    if (last.current.message !== message) last.current = { message, key: crypto.randomUUID() };
    const headers = { 'idempotency-key': last.current.key };
    void submit(async () => {
      const { id } = await send<{ id: string }>('POST', '/contracts', { serviceId, message }, headers);
      router.push(`/contratos/${id}`);
    });
  }
  return (
    <Stack component="form" spacing={2} onSubmit={onSubmit}>
      <TextField
        id="message"
        name="message"
        label="Conte o que você precisa"
        multiline
        rows={5}
        required
        slotProps={{ htmlInput: { minLength: 10, maxLength: 1000 } }}
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" loading={pending} disabled={disabled}>
        Solicitar contratação
      </Button>
      <Typography variant="body2" color="textSecondary">
        A cobrança só acontece se o prestador aceitar.
      </Typography>
    </Stack>
  );
}
