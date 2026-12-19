'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function AuthForm() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const { pending, disabled, error, submit } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    void submit(async () => {
      await send('POST', isNew ? '/auth/register' : '/auth/login', fields);
      router.push('/contratos');
      router.refresh(); // o cabeçalho é montado no servidor e precisa saber que agora há uma sessão
    });
  }
  return (
    <>
      <h1>{isNew ? 'Criar conta' : 'Entrar'}</h1>
      <form className="stack" onSubmit={onSubmit}>
        {isNew && (
          <>
            <label htmlFor="name">Nome</label>
            <input id="name" name="name" required minLength={2} maxLength={100} autoComplete="name" />
            <label htmlFor="role">Quero</label>
            <select id="role" name="role">
              <option value="CLIENT">Contratar serviços</option>
              <option value="PROVIDER">Oferecer serviços</option>
            </select>
          </>
        )}
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <label htmlFor="password">Senha</label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={isNew ? 'new-password' : 'current-password'}
        />
        {error && <p role="alert">{error}</p>}
        <button disabled={disabled}>{pending ? 'Aguarde…' : isNew ? 'Criar conta' : 'Entrar'}</button>
      </form>
      <button className="link" onClick={() => setIsNew(!isNew)}>
        {isNew ? 'Já tenho conta' : 'Ainda não tenho conta'}
      </button>
    </>
  );
}
