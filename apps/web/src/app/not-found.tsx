import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="narrow">
      <h1>Não encontramos esta página</h1>
      <p>
        O endereço pode estar errado ou o serviço foi pausado. <Link href="/">Ver serviços</Link>
      </p>
    </section>
  );
}
