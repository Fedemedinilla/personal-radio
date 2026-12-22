import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, accessCookieValue } from '@/lib/auth';

// Doble de la base con la misma regla que register_pin_attempt: cuenta por clave y corta al llegar al tope.
const attempts = new Map<string, number>();
const fakeDb = {
  rpc: async (fn: string, args: { p_ip_hash: string; p_max?: number }) => {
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

const { DELETE, POST } = await import('@/app/api/fede/login/route');

const SECRET = 'test-secret';
const TOKEN = 'token-de-prueba-0123456789abcdef0';

/** Un pedido desde un navegador que nunca abrió el link de invitación. */
function loginSinLink(pin: string, ip = '203.0.113.7', cookie = '') {
  return POST(
    new NextRequest('http://localhost/api/fede/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie },
      body: JSON.stringify({ pin }),
    }),
  );
}

async function login(pin: string, ip?: string) {
  return loginSinLink(pin, ip, `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}`);
}

beforeEach(() => {
  attempts.clear();
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  process.env.ADMIN_PIN = '4321';
});

describe('POST /api/fede/login', () => {
  it('con el PIN correcto deja la cookie HttpOnly', async () => {
    const res = await login('4321');
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^pr_admin=\d+\./);
    expect(cookie).toContain('HttpOnly');
    expect(cookie.toLowerCase()).toContain('samesite=strict');
  });

  it('corta en el sexto intento de la hora, aunque el PIN sea el correcto', async () => {
    for (let i = 0; i < 5; i++) expect((await login('0000')).status).toBe(401);
    expect((await login('0000')).status).toBe(429);
    expect((await login('4321')).status).toBe(429);
  });

  it('otra IP no hereda el bloqueo, pero hay un tope global de 20', async () => {
    for (let i = 0; i < 5; i++) await login('0000', '198.51.100.1');
    expect((await login('4321', '198.51.100.2')).status).toBe(200);

    attempts.clear();
    for (let i = 0; i < 20; i++) await login('0000', `192.0.2.${i}`);
    expect((await login('4321', '192.0.2.250')).status).toBe(429);
  });

  it('tope global de 40 por día aunque pase la hora', async () => {
    for (let i = 0; i < 40; i++) {
      await login('0000', `192.0.2.${i}`);
      if (i === 19) attempts.delete('global:pin'); // simula que pasó una hora
    }
    attempts.delete('global:pin');
    expect((await login('4321', '192.0.2.250')).status).toBe(429);
  });

  it('un acierto limpia los intentos de esa IP', async () => {
    for (let i = 0; i < 4; i++) await login('0000');
    expect((await login('4321')).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login('0000')).status).toBe(401);
  });

  it('rechaza un cuerpo que no es un PIN de 4 dígitos sin contar el intento', async () => {
    expect((await login('12')).status).toBe(400);
    expect(attempts.size).toBe(0);
  });
});

describe('POST /api/fede/login sin el link de invitación', () => {
  it('no deja probar el PIN, ni el correcto, y dice qué hacer', async () => {
    const res = await loginSinLink('4321');
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(((await res.json()) as { error: string }).error).toContain('link de invitación');
    expect(attempts.size).toBe(0);
  });

  it('una cookie de acceso falsa tampoco alcanza', async () => {
    expect((await loginSinLink('4321', '203.0.113.7', `${ACCESS_COOKIE}=basura`)).status).toBe(401);
    expect(attempts.size).toBe(0);
  });

  it('un anónimo no puede gastar el cupo global y dejar afuera al que tiene el link', async () => {
    for (let i = 0; i < 20; i++) await loginSinLink('0000', `192.0.2.${i}`);
    expect((await login('4321', '192.0.2.250')).status).toBe(200);
  });
});

describe('el aviso del 429', () => {
  it('no promete una hora: el corte puede ser el diario', async () => {
    attempts.set('global-day:pin', 40);
    const res = await login('4321');
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: string }).error).not.toMatch(/hora/i);
  });
});

describe('DELETE /api/fede/login (cerrar sesión)', () => {
  it('borra la cookie de admin con los mismos atributos y no toca la base', async () => {
    const res = await DELETE();
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('pr_admin=;');
    expect(cookie).toContain('Max-Age=0');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie.toLowerCase()).toContain('samesite=strict');
    expect(cookie).not.toContain('pr_access');
    expect(attempts.size).toBe(0);
  });
});
