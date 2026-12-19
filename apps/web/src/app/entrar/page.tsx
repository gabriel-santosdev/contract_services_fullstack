import Paper from '@mui/material/Paper';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/api';
import { AuthForm } from './auth-form';

export const metadata: Metadata = { title: 'Entrar' };

export default async function SignInPage() {
  if (await currentUser()) redirect('/contratos');
  return (
    <Paper component="section" sx={{ maxWidth: 460, mx: 'auto', my: { md: 3 }, p: { xs: 3, sm: 5 } }}>
      <AuthForm />
    </Paper>
  );
}
