import { expect, test } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations } from './helpers';

const NOTES = [
  { id: '1', content: 'Comprar hilo verde', color: 'sage', status: 'pending', created_at: '2026-12-16T12:00:00Z', updated_at: '2026-12-16T12:00:00Z' },
  { id: '2', content: 'Llamar a la veterinaria', color: 'sky', status: 'included', created_at: '2026-12-15T12:00:00Z', updated_at: '2026-12-15T12:00:00Z' },
];

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
});

test('el link de invitación guarda la cookie y saca el token de la dirección', async ({ page }) => {
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
  await enterAsElla(page);
  await expect(page).toHaveURL(/\/$/);
  expect(page.url()).not.toContain('key=');
});

test('sin cookie se ve /sin-acceso, y pasa axe', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoA11yViolations(page);
});

test('tablero con notas: se ven, no hay casilla «Para Fede» y pasa axe', async ({ page }) => {
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: NOTES } }));
  await enterAsElla(page);
  await expect(page.getByText('Comprar hilo verde')).toBeVisible();
  await expect(page.getByText('Para Fede')).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('tablero vacío y alta de una nota, con lo que manda al servidor', async ({ page }) => {
  let posted: unknown;
  await page.route('**/api/notes', (r) => {
    if (r.request().method() === 'POST') {
      posted = r.request().postDataJSON();
      return r.fulfill({
        status: 201,
        json: { note: { id: '9', status: 'pending', created_at: '2026-12-16T15:00:00Z', updated_at: '2026-12-16T15:00:00Z', ...(posted as object) } },
      });
    }
    return r.fulfill({ json: { notes: [] } });
  });
  await enterAsElla(page);
  await page.getByLabel('Nota nueva').fill('Regar el helecho');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.getByText('Regar el helecho')).toBeVisible();
  expect(posted).toMatchObject({ content: 'Regar el helecho' });
  await expectNoA11yViolations(page);
});

test('los inputs miden 16 px o más, para que iOS no haga zoom', async ({ page }) => {
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
  await enterAsElla(page);
  const sizes = await page.$$eval('input:not([type=checkbox]):not([type=radio]), textarea, select', (els) =>
    els.map((e) => parseFloat(getComputedStyle(e).fontSize)),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(16);
});
