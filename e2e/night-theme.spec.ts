import { expect, test, type Page } from '@playwright/test';
import { enterAsElla, expectNoA11yViolations, fakeNotes } from './helpers';
import { NOTE_COLORS } from '../src/lib/types';

// Tema de noche: de 21 a 5 en Buenos Aires las tres pestañas pasan al bosque con ámbar.
// axe revisa el contraste real de cada pantalla con los tokens de noche.
const NOTES = NOTE_COLORS.map((color) => ({ content: `Nota ${color}`, color }));

const EPISODE = {
  id: 'e1',
  publish_date: '2026-12-19',
  title: 'Edición viernes',
  daily_phrase: 'Un paso chico también cuenta.',
  summary_md: 'En corto.\n\n- El clima.',
  duration_sec: 3,
  audio_url: null,
};

async function at(page: Page, iso: string) {
  await page.clock.setFixedTime(new Date(iso));
  await fakeNotes(page, NOTES);
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [EPISODE] } }));
}

test('a las 23:30 el tablero está en el tema de noche y pasa axe', async ({ page }) => {
  await at(page, '2026-12-20T02:30:00Z');
  await enterAsElla(page);
  await expect(page.getByText('Nota sky')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  for (const meta of await page.locator('meta[name="theme-color"]').all()) {
    await expect(meta).toHaveAttribute('content', /#14201a/i);
  }
  await expectNoA11yViolations(page);
});

test('de noche Radio y Pausa también pasan axe', async ({ page }) => {
  await at(page, '2026-12-20T02:30:00Z');
  await enterAsElla(page, '/radio');
  await expect(page.getByText('Un paso chico también cuenta.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expectNoA11yViolations(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Pausa' }).click();
  await expect(page.getByText(/si te mareás, pará/i).first()).toBeVisible();
  await expectNoA11yViolations(page);
});

test('al mediodía no hay tema de noche', async ({ page }) => {
  await at(page, '2026-12-19T15:00:00Z');
  await enterAsElla(page);
  await expect(page.getByText('Nota sky')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'night');
});
