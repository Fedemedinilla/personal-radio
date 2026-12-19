import { expect, test } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations } from './helpers';

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
});

test('Pausa pasa axe y muestra el aviso', async ({ page }) => {
  await enterAsElla(page, '/pausa');
  await expect(page.getByText(/si te mareás, pará/i).first()).toBeVisible();
  await expectNoA11yViolations(page);
});

test('Radio sin episodios pasa axe', async ({ page }) => {
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [] } }));
  await enterAsElla(page, '/radio');
  await expect(page.getByText('Todavía no hay episodios')).toBeVisible();
  await expectNoA11yViolations(page);
});

test('la barra de pestañas lleva a las tres pantallas', async ({ page }) => {
  await enterAsElla(page);
  const nav = page.getByRole('navigation');
  await nav.getByRole('link', { name: 'Pausa' }).click();
  await expect(page).toHaveURL(/\/pausa$/);
  await nav.getByRole('link', { name: 'Radio' }).click();
  await expect(page).toHaveURL(/\/radio$/);
  await nav.getByRole('link', { name: 'Notas' }).click();
  await expect(page).toHaveURL(/\/$/);
});
