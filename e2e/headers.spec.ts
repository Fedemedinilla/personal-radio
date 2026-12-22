import { expect, test } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';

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
