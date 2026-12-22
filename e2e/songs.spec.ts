import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations, loginAsFede } from './helpers';

// «Tus canciones» (radio-8). El audio es el tono de muestra de 3 s, sin datos de nadie.
const SAMPLE = readFileSync(join(__dirname, 'fixtures', 'muestra.mp3'));

function serveSample(page: Page) {
  return page.route('**/__cancion-*.mp3', (r) => {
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

const SONGS = [
  { id: 's1', title: 'Primera de prueba', note: 'Una línea de prueba.', duration_sec: 3, audio_url: 'http://localhost:3100/__cancion-1.mp3' },
  { id: 's2', title: 'Segunda de prueba', note: null, duration_sec: 3, audio_url: 'http://localhost:3100/__cancion-2.mp3' },
];

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
});

test('sin canciones, Radio no muestra la sección', async ({ page }) => {
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [] } }));
  await page.route('**/api/songs', (r) => r.fulfill({ json: { songs: [] } }));
  await enterAsElla(page, '/radio');
  await expect(page.getByRole('heading', { name: 'Todavía no hay episodios' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tus canciones' })).toHaveCount(0);
});

test('con canciones: la lista, play y al terminar pasa sola a la siguiente, y pasa axe', async ({ page }) => {
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [] } }));
  await page.route('**/api/songs', (r) => r.fulfill({ json: { songs: SONGS } }));
  await serveSample(page);
  await enterAsElla(page, '/radio');

  await expect(page.getByRole('heading', { name: 'Tus canciones' })).toBeVisible();
  await expect(page.getByText('Una línea de prueba.')).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Escuchar Primera de prueba' }).click();
  await expect(page.getByRole('button', { name: 'Pausar Primera de prueba' })).toBeVisible();

  // El tono dura 3 s: al terminar, arranca la segunda sin tocar nada.
  await expect(page.getByRole('button', { name: 'Pausar Segunda de prueba' })).toBeVisible({ timeout: 10_000 });
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.src)).toContain('__cancion-2.mp3');
});

test('/fede: subir un MP3 en tres pasos, verlo en la lista y pasa axe', async ({ page, context, baseURL }) => {
  await loginAsFede(context, baseURL!);
  const steps: string[] = [];
  let songs: unknown[] = [];
  await page.route('**/api/fede/inbox', (r) => r.fulfill({ json: { notes: [] } }));
  await page.route('**/api/fede/songs', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { songs } });
    const body = r.request().postDataJSON() as { title: string; size_bytes: number };
    steps.push(`create ${body.title} ${body.size_bytes}`);
    return r.fulfill({
      status: 201,
      json: {
        song: { id: '00000000-0000-4000-8000-000000000001', title: body.title, status: 'pending' },
        upload: { url: 'http://localhost:3100/__storage/upload?token=tok', path: 'songs/x.mp3' },
      },
    });
  });
  await page.route('**/__storage/upload**', async (r) => {
    steps.push(`put ${r.request().method()} ${r.request().headers()['content-type']}`);
    return r.fulfill({ json: { Key: 'songs-audio/songs/x.mp3' } });
  });
  await page.route('**/api/fede/songs/*/ready', async (r) => {
    const { duration_sec } = r.request().postDataJSON() as { duration_sec: number };
    steps.push(`ready ${duration_sec > 0}`);
    songs = [{ id: '00000000-0000-4000-8000-000000000001', title: 'Mi cancion', note: null, duration_sec: 3, position: 0, status: 'ready', created_at: '2026-12-22T10:00:00Z' }];
    return r.fulfill({ json: { ok: true } });
  });

  await page.goto('/fede');
  await expect(page.getByRole('heading', { name: 'Tus canciones' })).toBeVisible();
  await expect(page.getByText('Todavía no subiste ninguna.')).toBeVisible();

  const region = page.getByRole('region', { name: 'Tus canciones' });
  await region.getByLabel('Archivo MP3').setInputFiles({ name: 'mi_cancion.mp3', mimeType: 'audio/mpeg', buffer: SAMPLE });
  await expect(region.getByLabel('Título')).toHaveValue('mi cancion');
  await region.getByLabel('Título').fill('Mi cancion');
  await page.getByRole('button', { name: 'Subir canción' }).click();

  await expect(page.getByText('Canción subida. Ya aparece en Radio.')).toBeVisible();
  expect(steps).toEqual([`create Mi cancion ${SAMPLE.length}`, 'put PUT audio/mpeg', 'ready true']);
  await expect(page.getByRole('button', { name: 'Borrar Mi cancion' })).toBeVisible();
  await expectNoA11yViolations(page);
});
