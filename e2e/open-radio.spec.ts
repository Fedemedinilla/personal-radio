import { expect, test, type Page } from '@playwright/test';
import { enterAsElla } from './helpers';

// Los días de episodio la app abre en Radio (SPEC §5.1), con lo que decidió Federico el 19/12:
// solo instalada, una vez por día y solo si el episodio de hoy ya salió.
const MONDAY = '2026-12-14';
const TUESDAY = '2026-12-15';

const episode = (date: string) => ({
  id: date,
  publish_date: date,
  title: `Edición ${date}`,
  daily_phrase: 'Un paso chico también cuenta.',
  summary_md: '- Arranque.',
  duration_sec: null,
  audio_url: null,
});

async function setup(page: Page, { day, episodes, standalone = true }: { day: string; episodes: readonly string[]; standalone?: boolean }) {
  await page.clock.setFixedTime(new Date(`${day}T09:00:00-03:00`));
  if (standalone) {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }));
  }
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: episodes.map(episode) } }));
}

test('un lunes con el episodio de hoy, instalada: abre en Radio', async ({ page }) => {
  await setup(page, { day: MONDAY, episodes: [MONDAY] });
  await enterAsElla(page);
  await expect(page).toHaveURL(/\/radio$/);
  await expect(page.getByRole('heading', { name: `Edición ${MONDAY}` })).toBeVisible();
});

test('la segunda vez el mismo día se queda en Notas', async ({ page }) => {
  await setup(page, { day: MONDAY, episodes: [MONDAY] });
  await enterAsElla(page);
  await expect(page).toHaveURL(/\/radio$/);
  await page.getByRole('link', { name: 'Notas' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByLabel('Nota nueva')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

for (const [name, opts] of [
  ['un martes', { day: TUESDAY, episodes: [TUESDAY] }],
  ['un lunes sin el episodio de hoy', { day: MONDAY, episodes: ['2026-12-11'] }],
  ['en una pestaña de Safari', { day: MONDAY, episodes: [MONDAY], standalone: false }],
] as const) {
  test(`${name}: se queda en Notas`, async ({ page }) => {
    await setup(page, opts);
    await enterAsElla(page);
    await expect(page.getByLabel('Nota nueva')).toBeVisible();
    // En Safari ni se piden los episodios: le damos un segundo y, si fuera a saltar, ya habría saltado.
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL(/\/$/);
  });
}
