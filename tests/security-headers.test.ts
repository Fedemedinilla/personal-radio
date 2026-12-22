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

/** La política partida en directivas: { 'media-src': ["'self'", ...] }. */
async function cspFor(env: 'production' | 'development') {
  const value = (await headersFor(env))['Content-Security-Policy'] ?? '';
  return Object.fromEntries(
    value.split('; ').map((directive) => {
      const [name, ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

describe('Content-Security-Policy', () => {
  it('en producción, la política exacta', async () => {
    expect(await cspFor('production')).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'", "'unsafe-inline'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'blob:'],
      'font-src': ["'self'"],
      'media-src': ["'self'", 'blob:', 'https://*.supabase.co'],
      'connect-src': ["'self'", 'https://*.supabase.co'],
      'manifest-src': ["'self'"],
      'worker-src': ["'self'"],
      'frame-src': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
    });
  });

  it('se aplica y no fuerza https: rompería localhost en Safari', async () => {
    const headers = await headersFor('production');
    expect(headers).toHaveProperty('Content-Security-Policy');
    expect(headers).not.toHaveProperty('Content-Security-Policy-Report-Only');
    expect(headers['Content-Security-Policy']).not.toContain('upgrade-insecure-requests');
  });

  it('next dev suma solo unsafe-eval (React) y ws (recarga en caliente)', async () => {
    const prod = await cspFor('production');
    expect(await cspFor('development')).toEqual({
      ...prod,
      'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      'connect-src': ["'self'", 'https://*.supabase.co', 'ws:'],
    });
  });
});
