'use client';
import AddIcon from '@mui/icons-material/AddOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { CATEGORIES } from '@contrata/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/client';
import { CATEGORY_LABEL } from '@/lib/labels';
import { useSubmit } from '@/lib/use-submit';

export function PublishDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { pending, disabled, error, submit, done } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { price, ...fields } = Object.fromEntries(new FormData(event.currentTarget));
    void submit(async () => {
      // Arredonda: em ponto flutuante, 19.99 * 100 dá 1998.9999999999998.
      await send('POST', '/services', { ...fields, priceCents: Math.round(Number(price) * 100) });
      router.refresh();
      setOpen(false);
      done();
    });
  }
  return (
    <>
      <Button variant="contained" size="large" startIcon={<AddIcon />} disabled={disabled} onClick={() => setOpen(true)}>
        Publicar serviço
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" aria-labelledby="publish-title">
        <form onSubmit={onSubmit}>
          <DialogTitle id="publish-title">Publicar serviço</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              <TextField
                id="title"
                name="title"
                label="Título"
                required
                autoFocus
                slotProps={{ htmlInput: { minLength: 5, maxLength: 120 } }}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5}>
                <TextField id="category" name="category" label="Categoria" select fullWidth defaultValue={CATEGORIES[0]}>
                  {CATEGORIES.map((c) => (
                    <MenuItem key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  id="price"
                  name="price"
                  label="Preço"
                  type="number"
                  required
                  fullWidth
                  slotProps={{
                    htmlInput: { min: 1, max: 1_000_000, step: '0.01', inputMode: 'decimal' },
                    input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> },
                  }}
                />
              </Stack>
              <TextField
                id="description"
                name="description"
                label="Descrição"
                helperText="Diga o que está incluído e o que não está."
                multiline
                rows={5}
                required
                slotProps={{ htmlInput: { minLength: 20, maxLength: 2000 } }}
              />
              {error && <Alert severity="error">{error}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 3, pt: 1 }}>
            <Button onClick={() => setOpen(false)}>Voltar</Button>
            <Button type="submit" variant="contained" loading={pending}>
              Publicar
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
