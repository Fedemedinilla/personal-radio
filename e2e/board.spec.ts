import { expect, test } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations, fakeNotes, NOTES_CODE } from './helpers';
import { E2E_ENV } from '../playwright.config';

const NOTES = [
  { content: 'Comprar hilo verde', color: 'sage' },
  { content: 'Llamar a la veterinaria', color: 'sky' },
] as const;

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
});

test('el link de invitación guarda la cookie y saca el token de la dirección', async ({ page }) => {
  await fakeNotes(page);
  await enterAsElla(page);
  await expect(page).toHaveURL(/\/$/);
  expect(page.url()).not.toContain('key=');
});

test('sin cookie se ve /sin-acceso, y pasa axe', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoA11yViolations(page);
});

test('tablero con notas: se abren en el teléfono, no hay casilla «Para Fede» y pasa axe', async ({ page }) => {
  await fakeNotes(page, [...NOTES]);
  await enterAsElla(page);
  await expect(page.getByText('Comprar hilo verde')).toBeVisible();
  await expect(page.getByText('Para Fede')).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('alta, cambio y borrado: al servidor solo le llega texto cifrado', async ({ page }) => {
  const server = await fakeNotes(page);
  await enterAsElla(page);
  await page.getByLabel('Nota nueva').fill('Regar el helecho');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.getByRole('listitem').getByText('Regar el helecho')).toBeVisible();
  expect(await server.read()).toEqual([{ content: 'Regar el helecho', color: 'butter', status: 'pending' }]);

  await page.getByRole('button', { name: 'Hecha' }).click();
  await expect(page.getByRole('button', { name: 'Ver las hechas (1)' })).toBeVisible();
  await expect.poll(() => server.read()).toEqual([{ content: 'Regar el helecho', color: 'butter', status: 'done' }]);
  expect(server.sent.join('\n')).not.toMatch(/Regar|helecho|butter|done/);
  expect(server.sent.join('\n')).not.toContain(NOTES_CODE);
  await expectNoA11yViolations(page);

  // Al volver a abrir la app siguen ahí.
  await page.reload();
  await page.getByRole('button', { name: 'Ver las hechas (1)' }).click();
  await expect(page.getByText('Regar el helecho')).toBeVisible();
  await page.getByRole('button', { name: 'Borrar' }).click();
  await page.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect.poll(() => server.notes.length).toBe(0);
});

test('la primera vez: el mensaje, la clave y recién ahí las notas', async ({ page }) => {
  const server = await fakeNotes(page, [], 'new');
  await page.addInitScript(() => localStorage.setItem('pr-welcome-dismissed', '1'));
  await page.goto(`/?key=${E2E_ENV.APP_ACCESS_TOKEN}`);
  await expect(page.getByRole('dialog', { name: 'Tus notas son solo tuyas' })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const start = page.getByRole('button', { name: 'Empezar a anotar' });
  await expect(start).toBeDisabled();
  await expect(page.getByLabel('Nota nueva')).toHaveCount(0);
  const code = (await page.getByRole('group', { name: 'Tu clave' }).innerText()).replace(/-/g, '');
  expect(code).toMatch(/^[0-9A-Z]{24}$/);
  await expectNoA11yViolations(page);

  await page.getByLabel('Ya la guardé en un lugar seguro').check();
  await start.click();
  await expect(page.getByLabel('Nota nueva')).toBeVisible();
  expect(server.sent).toHaveLength(1);
  expect(server.sent[0]).not.toContain(code);

  // Ni el mensaje ni la clave se vuelven a pedir, y la clave se puede volver a ver.
  await page.reload();
  await expect(page.getByLabel('Nota nueva')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver mi clave' }).click();
  expect((await page.getByRole('group', { name: 'Tu clave' }).innerText()).replace(/-/g, '')).toBe(code);
});

test('en un teléfono sin la clave, el link solo no alcanza para leer', async ({ page }) => {
  await fakeNotes(page, [...NOTES], 'no-key');
  await enterAsElla(page);
  await expect(page.getByRole('heading', { name: 'Poné tu clave' })).toBeVisible();
  await expect(page.getByText('Comprar hilo verde')).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByRole('textbox', { name: 'Tu clave' }).fill('A'.repeat(24));
  await page.getByRole('button', { name: 'Abrir mis notas' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Esa no es la clave' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Tu clave' }).fill(NOTES_CODE.toLowerCase());
  await page.getByRole('button', { name: 'Abrir mis notas' }).click();
  await expect(page.getByText('Comprar hilo verde')).toBeVisible();
});

test('si perdió la clave, borra todo y empieza con una nueva', async ({ page }) => {
  const server = await fakeNotes(page, [...NOTES], 'no-key');
  await enterAsElla(page);
  await page.getByRole('button', { name: 'Perdí la clave' }).click();
  expect(server.notes).toHaveLength(2);
  await page.getByRole('button', { name: 'Sí, borrar todas las notas' }).click();
  await expect(page.getByRole('heading', { name: 'Guardá tu clave' })).toBeVisible();
  expect(server.notes).toHaveLength(0);
});

test('los inputs miden 16 px o más, para que iOS no haga zoom', async ({ page }) => {
  for (const phone of ['no-key', 'has-key'] as const) {
    await page.unrouteAll();
    await fakeNotes(page, [], phone);
    await enterAsElla(page);
    await expect(phone === 'has-key' ? page.getByLabel('Nota nueva') : page.getByRole('textbox', { name: 'Tu clave' })).toBeVisible();
    const sizes = await page.$$eval('input:not([type=checkbox]):not([type=radio]), textarea, select', (els) =>
      els.map((e) => parseFloat(getComputedStyle(e).fontSize)),
    );
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect(s).toBeGreaterThanOrEqual(16);
  }
});
