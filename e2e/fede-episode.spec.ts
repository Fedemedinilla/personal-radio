import { expect, test } from '@playwright/test';
import { expectNoA11yViolations, loginAsFede } from './helpers';

test.beforeEach(async ({ page, context, baseURL }) => {
  await loginAsFede(context, baseURL!);
  await page.route('**/api/fede/inbox', (r) => r.fulfill({ json: { notes: [] } }));
});

test('«Generar episodio ahora» manda force y avisa que ya se está generando', async ({ page }) => {
  let body: unknown = null;
  await page.route('**/api/fede/episode', async (r) => {
    body = r.request().postDataJSON();
    await r.fulfill({ status: 202, json: { status: 'queued' } });
  });
  await page.goto('/fede');
  await page.getByLabel('Rehacerlo aunque ya exista').check();
  await page.getByRole('button', { name: 'Generar episodio ahora' }).click();
  await expect(page.getByRole('region', { name: 'Episodio' }).getByRole('status')).toContainText('En unos minutos aparece en Radio');
  expect(body).toEqual({ force: true });
  await expectNoA11yViolations(page);
});

test('si ya hay uno generándose, lo dice y no rompe', async ({ page }) => {
  await page.route('**/api/fede/episode', (r) =>
    r.fulfill({ status: 409, json: { error: 'Ya se está generando un episodio' } }),
  );
  await page.goto('/fede');
  await page.getByRole('button', { name: 'Generar episodio ahora' }).click();
  await expect(page.getByRole('region', { name: 'Episodio' }).getByRole('status')).toContainText('Ya se está generando un episodio');
  await expect(page.getByRole('button', { name: 'Generar episodio ahora' })).toBeEnabled();
});
