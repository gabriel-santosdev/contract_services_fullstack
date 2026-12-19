import { uuidv7, type Category } from '@contrata/shared';
import { createDb } from './db';
import { createService } from './modules/catalog';
import { hashPassword } from './modules/identity';

// Só dados de desenvolvimento. Rodar de novo não faz nada.
const services: [string, Category, number, string][] = [
  ['Pintura de apartamento até 70 m²', 'REFORMAS', 189000, 'Duas demãos em paredes e teto, com proteção de piso e móveis. Tinta por conta do cliente.'],
  ['Troca de chuveiro e tomadas', 'REFORMAS', 18000, 'Visita de até duas horas com eletricista. Inclui teste do disjuntor e da fiação do ponto.'],
  ['Limpeza pós-obra', 'LIMPEZA', 65000, 'Equipe de duas pessoas por um dia. Remoção de respingos, pó fino e resíduos leves.'],
  ['Faxina semanal', 'LIMPEZA', 16013, 'Seis horas de limpeza residencial. Serviço de teste: a primeira cobrança é recusada de propósito.'],
  ['Landing page em Next.js', 'TECNOLOGIA', 240000, 'Uma página responsiva, com formulário de contato, métricas básicas e publicação.'],
  ['Revisão de código TypeScript', 'TECNOLOGIA', 45000, 'Leitura de um repositório de até 10 mil linhas e relatório com os pontos por prioridade.'],
  ['Identidade visual para pequenos negócios', 'DESIGN', 150000, 'Logotipo, paleta, tipografia e um guia curto de uso. Duas rodadas de ajuste.'],
  ['Aula particular de violão', 'AULAS', 9000, 'Uma hora, presencial ou por vídeo, para quem está começando ou quer voltar a tocar.'],
];

async function main() {
  const db = createDb();
  const password_hash = await hashPassword('demo12345');
  const provider = { id: uuidv7(), name: 'Bia Andrade', role: 'PROVIDER' as const };
  const inserted = await db
    .insertInto('users')
    .values([
      { ...provider, email: 'prestador@demo.dev', password_hash },
      { id: uuidv7(), name: 'Caio Lima', role: 'CLIENT', email: 'cliente@demo.dev', password_hash },
    ])
    .onConflict((oc) => oc.column('email').doNothing())
    .returning('id')
    .execute();
  if (inserted.some((user) => user.id === provider.id)) {
    for (const [title, category, priceCents, description] of services) {
      await createService(db, provider, { title, category, priceCents, description });
    }
  }
  await db.destroy();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
