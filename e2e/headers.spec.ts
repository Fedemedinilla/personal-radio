import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { atNoonInBuenosAires, enterAsElla, loginAsFede } from './helpers';

// Las cabeceras de seguridad sobre el build de producción, como las manda el servidor.

const PATHS = [
  ['/sin-acceso', 200],
  ['/fede/ingresar', 200],
  ['/', 200], // sin cookie, el proxy la reescribe a /sin-acceso
  ['/api/notes', 401],
  [`/?key=${E2E_ENV.APP_ACCESS_TOKEN}`, 303],
  ['/manifest.webmanifest', 200],
  ['/apple-touch-icon.png', 200],
] as const;

for (const [path, status] of PATHS) {
  test(`cabeceras en ${path.split('?')[0]} (${status})`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(status);
    const h = res.headers();
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['permissions-policy']).toContain('microphone=()');
    expect(h['x-powered-by']).toBeUndefined();
  });
}

test.describe('Content-Security-Policy', () => {
  const SAMPLE = readFileSync(join(__dirname, 'fixtures', 'muestra.mp3'));
  // Storage en producción es otro origen: con localhost, 'self' taparía un permiso que falta.
  const STORAGE = 'https://ref.supabase.co/storage/v1/object';
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' };

  /** Junta lo que la política bloquea, por el evento y por la consola. */
  async function watchCsp(page: Page) {
    const seen: string[] = [];
    await page.exposeFunction('__reportCsp', (what: string) => seen.push(what));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __reportCsp: (what: string) => void }).__reportCsp(`${e.effectiveDirective} ${e.blockedURI}`);
      });
    });
    page.on('console', (m) => {
      if (/content security policy/i.test(m.text())) seen.push(`consola: ${m.text()}`);
    });
    return seen;
  }

  /** Cada página que se abre tiene que venir con la política: sin ella, no violarla no prueba nada. */
  function watchDocuments(page: Page) {
    const missing: string[] = [];
    let documents = 0;
    page.on('response', (r) => {
      if (r.request().resourceType() !== 'document' || r.status() !== 200) return;
      documents++;
      if (!r.headers()['content-security-policy']?.includes("frame-ancestors 'none'")) missing.push(r.url());
    });
    return () => {
      expect(documents).toBeGreaterThan(0);
      expect(missing).toEqual([]);
    };
  }

  /** Como Storage: por rangos, que es como iOS pide el audio. */
  function serveAudio(r: Route) {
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
  }

  let violations: string[];
  let expectPolicyOnDocuments: () => void;

  test.beforeEach(async ({ page }) => {
    await atNoonInBuenosAires(page);
    violations = await watchCsp(page);
    expectPolicyOnDocuments = watchDocuments(page);
  });

  test('Notas no la viola', async ({ page }) => {
    const note = { id: '1', content: 'Comprar hilo verde', color: 'sage', status: 'pending', created_at: '2026-12-16T12:00:00Z', updated_at: '2026-12-16T12:00:00Z' };
    await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [note] } }));
    await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [] } }));
    await enterAsElla(page);
    await expect(page.getByText('Comprar hilo verde')).toBeVisible();
    // Las fuentes, el ícono y el manifest salen del mismo origen.
    const assets = await page.evaluate(async () => {
      await document.fonts.ready;
      const icon = new Image();
      icon.src = '/icons/icon-192.png';
      await icon.decode();
      return { fonts: [...document.fonts].filter((f) => f.status === 'loaded').length, icon: icon.naturalWidth };
    });
    expect(assets.fonts).toBeGreaterThan(0);
    expect(assets.icon).toBe(192);
    const cdp = await page.context().newCDPSession(page);
    const manifest = await cdp.send('Page.getAppManifest');
    expect(manifest.data).toContain('Tu radio');
    expect(violations).toEqual([]);
    expectPolicyOnDocuments();
  });

  test('Radio reproduce el episodio y una canción desde Supabase', async ({ page }) => {
    const episode = { id: 'e1', publish_date: '2026-12-16', title: 'Episodio de prueba', daily_phrase: 'Frase.', summary_md: 'En corto.', duration_sec: 3, audio_url: `${STORAGE}/sign/episodes-audio/e1.mp3?token=t` };
    const song = { id: 's1', title: 'Primera de prueba', note: null, duration_sec: 3, audio_url: `${STORAGE}/sign/songs-audio/s1.mp3?token=t` };
    await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [episode] } }));
    await page.route('**/api/songs', (r) => r.fulfill({ json: { songs: [song] } }));
    await page.route(/^https:\/\/ref\.supabase\.co\//, serveAudio);
    await enterAsElla(page, '/radio');

    // Por archivo y no por cantidad de <audio>: puede haber uno por reproductor o uno solo para todo.
    const loaded = (file: string) =>
      page.locator('audio').evaluateAll(
        (all, f) => all.some((a) => (a as HTMLAudioElement).currentSrc.includes(f) && (a as HTMLAudioElement).readyState > 0),
        file,
      );
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    await expect.poll(() => loaded('episodes-audio/e1.mp3')).toBe(true);
    await page.getByRole('button', { name: 'Escuchar Primera de prueba' }).click();
    await expect(page.getByRole('button', { name: 'Pausar Primera de prueba' })).toBeVisible();
    await expect.poll(() => loaded('songs-audio/s1.mp3')).toBe(true);
    expect(violations).toEqual([]);
    expectPolicyOnDocuments();
  });

  test('Pausa no la viola, tampoco con la respiración andando', async ({ page }) => {
    await enterAsElla(page, '/pausa');
    await page.getByRole('main').getByRole('button').first().click();
    await expect(page.getByText(/quedan/)).toBeVisible();
    expect(violations).toEqual([]);
    expectPolicyOnDocuments();
  });

  test('/sin-acceso y el PIN de /fede no la violan', async ({ page }) => {
    await page.route('**/api/access', (r) => r.fulfill({ status: 401, json: { error: 'Ese link no anda' } }));
    await page.goto('/');
    await page.getByLabel('Tu link').fill('no-es');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText('Ese link no anda')).toBeVisible();
    await page.goto('/fede');
    await expect(page.getByLabel(/pin/i)).toBeVisible();
    expect(violations).toEqual([]);
    expectPolicyOnDocuments();
  });

  test('/fede lee la duración del MP3 y lo sube directo a Supabase', async ({ page, context, baseURL }) => {
    await loginAsFede(context, baseURL!);
    let uploaded = 0;
    await page.route('**/api/fede/**', (r) => r.fulfill({ json: { notes: [], topics: [], recommendations: [] } }));
    await page.route('**/api/fede/songs', (r) =>
      r.request().method() === 'GET'
        ? r.fulfill({ json: { songs: [] } })
        : r.fulfill({ status: 201, json: { song: { id: 's1' }, upload: { url: `${STORAGE}/upload/sign/songs-audio/s1.mp3?token=t`, path: 's1.mp3' } } }),
    );
    await page.route('**/api/fede/songs/*/ready', (r) => r.fulfill({ json: { ok: true } }));
    await page.route(/^https:\/\/ref\.supabase\.co\//, (r) => {
      if (r.request().method() === 'PUT') uploaded++;
      return r.fulfill({ json: { Key: 's1.mp3' }, headers: CORS });
    });

    await page.goto('/fede');
    const region = page.getByRole('region', { name: 'Tus canciones' });
    await region.getByLabel('Archivo MP3').setInputFiles({ name: 'prueba.mp3', mimeType: 'audio/mpeg', buffer: SAMPLE });
    await page.getByRole('button', { name: 'Subir canción' }).click();
    await expect(page.getByText('Canción subida. Ya aparece en Radio.')).toBeVisible();
    expect(uploaded).toBe(1);
    expect(violations).toEqual([]);
    expectPolicyOnDocuments();
  });

  test('bloquea scripts, conexiones, audio, iframes y <base> de otro sitio', async ({ page }) => {
    // Los otros sitios responden bien: si algo no llega, lo frenó la política.
    await page.route(/^https:\/\/evil\.example\//, (r) =>
      r.fulfill({ body: 'window.__evil = true', contentType: 'text/javascript', headers: CORS }),
    );
    await enterAsElla(page, '/pausa');
    const result = await page.evaluate(async () => {
      const load = (el: HTMLElement) =>
        new Promise<string>((resolve) => {
          el.onload = () => resolve('cargó');
          el.onerror = () => resolve('bloqueado');
          document.body.append(el);
        });
      const script = await load(Object.assign(document.createElement('script'), { src: 'https://evil.example/x.js' }));
      const connect = await fetch('https://evil.example/x').then(() => 'cargó', () => 'bloqueado');
      document.body.append(
        Object.assign(document.createElement('iframe'), { src: 'https://evil.example/marco' }),
        Object.assign(document.createElement('audio'), { src: 'https://evil.example/x.mp3', preload: 'auto' }),
      );
      document.head.append(Object.assign(document.createElement('base'), { href: 'https://evil.example/' }));
      return { script, connect, base: document.baseURI.startsWith('https://evil.example/') };
    });
    expect(result).toEqual({ script: 'bloqueado', connect: 'bloqueado', base: false });
    const blocked = () => [...new Set(violations.filter((v) => !v.startsWith('consola')).map((v) => v.split(' ')[0]))].sort();
    await expect.poll(blocked).toEqual(['base-uri', 'connect-src', 'frame-src', 'media-src', 'script-src-elem']);
  });
});
