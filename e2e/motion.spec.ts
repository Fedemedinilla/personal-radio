import { expect, test, type Page } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla } from './helpers';

// Movimiento de toda la app (SPEC §5.2): sutil, sin trabar el toque siguiente y apagado con «Reducir movimiento».
const note = (id: string, content: string) => ({ id, content, color: 'butter', status: 'pending', created_at: '2026-12-16T12:00:00Z' });

async function openBoard(page: Page) {
  await atNoonInBuenosAires(page);
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [note('n1', 'Regar las plantas'), note('n2', 'Llamar al vete')] } }));
  await page.route('**/api/notes/*', (r) => r.fulfill({ status: 204 }));
  await enterAsElla(page);
  await expect(page.getByText('Llamar al vete')).toBeVisible();
}

const runningOnce = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).length);

/** Aprieta sin soltar y devuelve el tamaño al que llega. */
async function pressedScale(page: Page, name: string) {
  const button = page.getByRole('button', { name }).first();
  const box = await button.boundingBox();
  if (!box) throw new Error('sin botón');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  const scale = await button.evaluate((el) => getComputedStyle(el).scale);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  return scale;
}

test('un botón se hunde apenas al apretarlo', async ({ page }) => {
  await openBoard(page);
  expect(await pressedScale(page, 'Color')).toBe('0.96');
});

test('al borrar una nota, la de abajo se desliza a su lugar', async ({ page }) => {
  await openBoard(page);
  await expect.poll(() => runningOnce(page)).toBe(0);
  const second = page.locator('[data-note]', { hasText: 'Llamar al vete' });
  // Anota cada deslizamiento de la segunda nota.
  await second.evaluate((el) => {
    const animate = el.animate.bind(el);
    el.animate = (...args) => {
      el.setAttribute('data-moved', JSON.stringify(args[0]));
      return animate(...args);
    };
  });
  await page.getByRole('button', { name: 'Borrar' }).first().click();
  await page.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(page.getByText('Regar las plantas')).toHaveCount(0);
  await expect(second).toHaveAttribute('data-moved', /translate/);
});

test('con Reducir movimiento no hay animaciones y todo sigue andando', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBoard(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await pressedScale(page, 'Color')).toBe('none');
  await page.getByRole('button', { name: 'Borrar' }).first().click();
  await page.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(page.getByText('Regar las plantas')).toHaveCount(0);
});
