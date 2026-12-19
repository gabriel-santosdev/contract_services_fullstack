'use client';
import PersonIcon from '@mui/icons-material/PersonOutlined';
import StoreIcon from '@mui/icons-material/StorefrontOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import type { Role } from '@contrata/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

const DEMO = [
  { email: 'cliente@demo.dev', label: 'Sou cliente', icon: <PersonIcon /> },
  { email: 'prestador@demo.dev', label: 'Sou prestador', icon: <StoreIcon /> },
];

export function AuthForm() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const [role, setRole] = useState<Role>('CLIENT');
  const { pending, disabled, error, submit } = useSubmit();

  const enter = (path: string, body: object) =>
    submit(async () => {
      await send('POST', path, body);
      router.push('/contratos');
      router.refresh(); // o cabeçalho é montado no servidor e precisa saber que agora há uma sessão
    });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    void (isNew ? enter('/auth/register', { ...fields, role }) : enter('/auth/login', fields));
  }

  return (
    <>
      <Typography variant="h2" component="h1" sx={{ mb: 3 }}>
        {isNew ? 'Criar conta' : 'Entrar'}
      </Typography>
      <Stack component="form" spacing={2.5} onSubmit={onSubmit}>
        {isNew && (
          <>
            <ToggleButtonGroup
              exclusive
              fullWidth
              color="primary"
              aria-label="Tipo de conta"
              value={role}
              onChange={(_event, value: Role | null) => value && setRole(value)}
            >
              <ToggleButton value="CLIENT" sx={{ gap: 1 }}>
                <PersonIcon fontSize="small" /> Quero contratar
              </ToggleButton>
              <ToggleButton value="PROVIDER" sx={{ gap: 1 }}>
                <StoreIcon fontSize="small" /> Quero oferecer
              </ToggleButton>
            </ToggleButtonGroup>
            <TextField
              id="name"
              name="name"
              label="Nome"
              required
              autoComplete="name"
              slotProps={{ htmlInput: { minLength: 2, maxLength: 100 } }}
            />
          </>
        )}
        <TextField id="email" name="email" type="email" label="E-mail" required autoComplete="email" />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Senha"
          required
          helperText={isNew ? 'Pelo menos 8 caracteres' : undefined}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          slotProps={{ htmlInput: { minLength: 8 } }}
        />
        {error && <Alert severity="error">{error}</Alert>}
        <Button type="submit" variant="contained" size="large" loading={pending} disabled={disabled}>
          {isNew ? 'Criar conta' : 'Entrar'}
        </Button>
      </Stack>
      <Button fullWidth size="large" onClick={() => setIsNew(!isNew)} sx={{ mt: 1 }}>
        {isNew ? 'Já tenho conta' : 'Ainda não tenho conta'}
      </Button>
      <Divider sx={{ my: 3, color: 'text.secondary' }}>ou use uma conta de teste</Divider>
      <Stack direction="row" spacing={1.5}>
        {DEMO.map(({ email, label, icon }) => (
          <Button
            key={email}
            fullWidth
            variant="outlined"
            size="large"
            startIcon={icon}
            disabled={disabled}
            onClick={() => enter('/auth/login', { email, password: 'demo12345' })}
            sx={{ px: 1 }}
          >
            {label}
          </Button>
        ))}
      </Stack>
    </>
  );
}
