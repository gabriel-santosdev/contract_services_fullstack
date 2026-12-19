'use client';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { useRouter } from 'next/navigation';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function ServiceSwitch({ id, active, title }: { id: string; active: boolean; title: string }) {
  const router = useRouter();
  const { disabled, error, submit, done } = useSubmit();
  const toggle = () =>
    submit(async () => {
      await send('PATCH', `/services/${id}`, { active: !active });
      router.refresh();
      done();
    });
  return (
    <div>
      <FormControlLabel
        label={active ? 'Publicado' : 'Pausado'}
        control={
          <Switch
            checked={active}
            disabled={disabled}
            onChange={toggle}
            slotProps={{ input: { 'aria-label': `Publicado: ${title}` } }}
          />
        }
      />
      {error && (
        <Typography role="alert" variant="body2" color="error">
          {error}
        </Typography>
      )}
    </div>
  );
}
