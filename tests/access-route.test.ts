import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accessCookieValue } from '@/lib/auth';

// Mismo doble de la base que tests/pin-login.test.ts, con un interruptor para simularla caída.
const attempts = new Map<string, number>();
let dbDown = false;
const fakeDb = {
  rpc: async (fn: string, args: { p_ip_hash: string; p_max?: number }) => {
    if (dbDown) return { data: null, error: new Error('base caída') };
    if (fn === 'clear_pin_attempts') {
      attempts.delete(args.p_ip_hash);
      return { data: null, error: null };
    }
    const n = attempts.get(args.p_ip_hash) ?? 0;
    if (n >= (args.p_max ?? 5)) return { data: false, error: null };
    attempts.set(args.p_ip_hash, n + 1);
    return { data: true, error: null };
  },
};
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => fakeDb }));

const { POST } = await import('@/app/api/access/route');

const SECRET = 'test-secret';
const TOKEN = 'token-de-prueba-0123456789abcdef0';

function paste(key: string, ip = '203.0.113.7') {
  return POST(
    new NextRequest('http://localhost/api/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ key }),
    }),
  );
}

beforeEach(() => {
  attempts.clear();
  dbDown = false;
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
});

describe('POST /api/access', () => {
  it('acepta el link completo o el código solo, y deja la cookie HttpOnly', async () => {
    for (const key of [`https://app.example/?key=${TOKEN}`, TOKEN]) {
      const res = await paste(key);
      expect(res.status).toBe(200);
      const cookie = res.headers.get('set-cookie') ?? '';
      expect(cookie).toContain(`pr_access=${await accessCookieValue(SECRET, TOKEN)};`);
      expect(cookie).toContain('HttpOnly');
    }
  });

  it('un anónimo no puede llenar el cupo global y dejar afuera al que pega el link correcto', async () => {
    for (let i = 0; i < 20; i++) expect((await paste('basura', `192.0.2.${i}`)).status).toBe(401);
    const res = await paste(`https://app.example/?key=${TOKEN}`, '192.0.2.250');
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('pr_access=');
  });

  it('tampoco corta al que se equivocó cinco veces y después pega el correcto', async () => {
    for (let i = 0; i < 5; i++) await paste('basura');
    expect((await paste(TOKEN)).status).toBe(200);
  });

  it('el link correcto no toca la base: entra aunque esté caída', async () => {
    dbDown = true;
    expect((await paste(TOKEN)).status).toBe(200);
  });

  it('las claves malas se cuentan y se cortan en la sexta, sin prometer una hora', async () => {
    for (let i = 0; i < 5; i++) expect((await paste('basura')).status).toBe(401);
    const res = await paste('basura');
    expect(res.status).toBe(429);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(((await res.json()) as { error: string }).error).not.toMatch(/hora/i);
  });
});
