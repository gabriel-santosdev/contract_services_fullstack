import { expect, test, type Browser, type Page } from '@playwright/test';

/** Cliente e prestador usam navegadores separados, como na vida real. */
async function signIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/entrar', { waitUntil: 'networkidle' });
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('demo12345');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/contratos$/);
  return page;
}

async function requestService(client: Page, title: string): Promise<string> {
  await client.goto('/');
  await client.getByLabel('Buscar serviços').fill(title);
  await client.getByRole('button', { name: 'Buscar' }).click();
  await client.getByRole('link', { name: title }).click();
  await client.getByLabel('Conte o que você precisa').fill('Preciso do serviço na próxima semana.');
  await client.getByRole('button', { name: 'Solicitar contratação' }).click();
  await expect(client).toHaveURL(/\/contratos\/[0-9a-f-]{36}$/);
  return client.url();
}

test('pagamento recusado é repetido e o serviço é concluído', async ({ browser }) => {
  const client = await signIn(browser, 'cliente@demo.dev');
  const url = await requestService(client, 'Faxina semanal');
  await expect(client.getByRole('complementary')).toContainText('Aguardando prestador');

  const provider = await signIn(browser, 'prestador@demo.dev');
  await provider.goto(url);
  await provider.getByRole('button', { name: 'Aceitar pedido' }).click();
  // Sem recarregar: a página percebe sozinha que o outro serviço terminou a cobrança.
  await expect(provider.getByRole('complementary')).toContainText('Pagamento recusado');

  await client.reload();
  await client.getByRole('button', { name: 'Tentar pagamento de novo' }).click();
  await expect(client.getByRole('complementary')).toContainText('Em andamento');
  await client.getByRole('button', { name: 'Confirmar conclusão' }).click();
  await expect(client.getByRole('complementary')).toContainText('Concluído');
  await expect(client.getByRole('listitem').filter({ hasText: 'Pagamento recusado' })).toBeVisible();
});

test('o prestador é avisado quando o cliente cancelou antes', async ({ browser }) => {
  const client = await signIn(browser, 'cliente@demo.dev');
  const url = await requestService(client, 'Limpeza pós-obra');
  const provider = await signIn(browser, 'prestador@demo.dev');
  await provider.goto(url);
  await expect(provider.getByRole('button', { name: 'Aceitar pedido' })).toBeVisible();

  await client.getByRole('button', { name: 'Cancelar pedido' }).click();
  await expect(client.getByRole('complementary')).toContainText('Cancelado');

  await provider.getByRole('button', { name: 'Aceitar pedido' }).click();
  await expect(provider.getByRole('complementary')).toContainText('Cancelado');
  await expect(provider.getByText('O contrato mudou enquanto você olhava')).toBeVisible();
});

test('visitante navega no catálogo, mas precisa entrar para ver contratos', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Tecnologia', exact: true }).click();
  await expect(page.getByRole('link', { name: /Faxina semanal/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Landing page em Next.js/ })).toBeVisible();
  await page.goto('/contratos');
  await expect(page).toHaveURL(/\/entrar$/);
});

test('formulário não pode ser enviado antes de a página estar pronta, o que perderia os dados', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeDisabled();
});

test('o prestador publica um serviço e depois pausa', async ({ browser }) => {
  const title = `Serviço novo ${crypto.randomUUID().slice(0, 8)}`;
  const provider = await signIn(browser, 'prestador@demo.dev');
  await provider.goto('/meus-servicos');
  await provider.getByRole('button', { name: 'Publicar serviço' }).click();
  await provider.getByLabel('Título').fill(title);
  await provider.getByLabel('Preço').fill('19.99');
  await provider.getByLabel('Descrição').fill('Uma descrição com mais de vinte caracteres.');
  await provider.getByRole('button', { name: 'Publicar', exact: true }).click();

  const item = provider.getByRole('listitem').filter({ hasText: title });
  await expect(item).toContainText('19,99');
  await item.getByRole('switch').click();
  await expect(item).toContainText('Pausado');
  await provider.goto(`/?q=${encodeURIComponent(title)}`);
  await expect(provider.getByText('Nenhum serviço encontrado')).toBeVisible();
});
