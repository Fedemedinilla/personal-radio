import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations } from './helpers';

// Un episodio de muestra: 3 s de tono generado con ffmpeg, sin voz ni datos de nadie.
const SAMPLE = readFileSync(join(__dirname, 'fixtures', 'muestra.mp3'));
const AUDIO_URL = 'http://localhost:3100/__muestra.mp3';

const EPISODES = [
  {
    id: 'e2',
    publish_date: '2026-12-16',
    title: 'Edición miércoles: mitad de semana',
    daily_phrase: 'Hoy alcanza con una cosa bien hecha.',
    summary_md: 'En corto.\n\n- El clima: calor, agua y sombra.\n- Tus pendientes.',
    duration_sec: 3,
    audio_url: AUDIO_URL,
  },
  {
    id: 'e1',
    publish_date: '2026-12-14',
    title: 'Edición lunes: arrancamos livianos',
    daily_phrase: 'Un paso chico también cuenta.',
    summary_md: '- Arranque de semana.',
    duration_sec: null,
    audio_url: null,
  },
];

async function withEpisodes(page: Page, episodes: unknown[]) {
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes } }));
  // Como Storage: responde por rangos, que es lo que el <audio> necesita para moverse en el archivo.
  await page.route('**/__muestra.mp3', (r) => {
    const range = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] ?? '');
    const headers = { 'accept-ranges': 'bytes', 'content-type': 'audio/mpeg' };
    if (!range) return r.fulfill({ body: SAMPLE, headers });
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : SAMPLE.length - 1;
    return r.fulfill({
      status: 206,
      body: SAMPLE.subarray(start, end + 1),
      headers: { ...headers, 'content-range': `bytes ${start}-${end}/${SAMPLE.length}` },
    });
  });
}

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
});

test('sin episodios: el estado vacío, y pasa axe', async ({ page }) => {
  await withEpisodes(page, []);
  await enterAsElla(page, '/radio');
  await expect(page.getByRole('heading', { name: 'Todavía no hay episodios' })).toBeVisible();
  await expectNoA11yViolations(page);
});

test('el episodio de hoy: frase, reproductor, resumen y anteriores, y pasa axe', async ({ page }) => {
  await withEpisodes(page, EPISODES);
  await enterAsElla(page, '/radio');
  await expect(page.getByText('Hoy alcanza con una cosa bien hecha.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Edición miércoles: mitad de semana' })).toBeVisible();

  const play = page.getByRole('button', { name: 'Reproducir' });
  await expect(play).toBeVisible();
  for (const name of ['Atrasar 15 segundos', 'Adelantar 15 segundos']) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Posición del episodio' })).toBeVisible();

  const speed = page.getByRole('button', { name: /Velocidad/ });
  await expect(speed).toHaveText('1x');
  await speed.click();
  await expect(speed).toHaveText('1.25x');
  await speed.click();
  await expect(speed).toHaveText('1.5x');
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.playbackRate)).toBe(1.5);
  await speed.click();
  await expect(speed).toHaveText('1x');

  await page.getByText('Ver resumen escrito').click();
  await expect(page.getByText('El clima: calor, agua y sombra.')).toBeVisible();

  await expect(page.getByRole('button', { name: /Lunes 14 de diciembre/ })).toBeVisible();
  await expectNoA11yViolations(page);
});

test('Media Session lleva el título para la pantalla bloqueada', async ({ page }) => {
  await withEpisodes(page, EPISODES);
  await enterAsElla(page, '/radio');
  await expect(page.getByRole('button', { name: 'Reproducir' })).toBeVisible();
  const meta = await page.evaluate(() => ({ title: navigator.mediaSession.metadata?.title, artist: navigator.mediaSession.metadata?.artist }));
  expect(meta).toEqual({ title: 'Edición miércoles: mitad de semana', artist: 'Radio' });
});

test('±15 s mueve la posición dentro del audio', async ({ page }) => {
  await withEpisodes(page, EPISODES);
  await enterAsElla(page, '/radio');
  const audio = page.locator('audio');
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.readyState)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Adelantar 15 segundos' }).click();
  // El audio de muestra dura 3 s: adelantar 15 lo lleva al final, no más allá.
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => Math.round(a.currentTime))).toBe(3);
  await page.getByRole('button', { name: 'Atrasar 15 segundos' }).click();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(0);
});

test('un episodio anterior sin audio dice que salió solo escrito', async ({ page }) => {
  await withEpisodes(page, EPISODES);
  await enterAsElla(page, '/radio');
  await page.getByRole('button', { name: /Lunes 14 de diciembre/ }).click();
  await expect(page.getByRole('heading', { name: 'Edición lunes: arrancamos livianos' })).toBeVisible();
  await expect(page.getByText('Este episodio salió solo escrito.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir' })).toHaveCount(0);
});

test('si la API falla, lo dice y deja reintentar', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/episodes', (r) => {
    calls++;
    return calls === 1 ? r.fulfill({ status: 500, json: { error: 'x' } }) : r.fulfill({ json: { episodes: [] } });
  });
  await enterAsElla(page, '/radio');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Todavía no hay episodios' })).toBeVisible();
});

test('con Reducir movimiento, la luz entre hojas queda quieta', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withEpisodes(page, EPISODES);
  await enterAsElla(page, '/radio');
  const light = page.getByTestId('leaf-light');
  await expect(light).toHaveAttribute('data-phase', 'afternoon');
  const animation = await light.locator('g').first().evaluate((g) => getComputedStyle(g).animationName);
  expect(animation).toBe('none');
});
