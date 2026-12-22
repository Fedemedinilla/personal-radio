import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../next.config';

// Las cabeceras que Next manda en cada respuesta, leídas de next.config.ts.
async function headersFor(env: 'production' | 'development') {
  vi.stubEnv('NODE_ENV', env);
  const rules = (await nextConfig.headers?.()) ?? [];
  expect(rules.map((r) => r.source)).toEqual(['/(.*)']);
  return Object.fromEntries(rules[0].headers.map((h) => [h.key, h.value]));
}

afterEach(() => vi.unstubAllEnvs());

describe('cabeceras de seguridad', () => {
  it('cierra iframes, tipos adivinados, referer y permisos del navegador', async () => {
    expect(await headersFor('production')).toMatchObject({
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    });
  });

  it('no manda HSTS: lo pone Vercel', async () => {
    expect(await headersFor('production')).not.toHaveProperty('Strict-Transport-Security');
  });

  it('no anuncia el framework', () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
