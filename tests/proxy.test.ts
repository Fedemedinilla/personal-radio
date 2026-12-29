import { NextRequest } from 'next/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCESS_COOKIE, ADMIN_COOKIE, accessCookieValue, adminCookieValue } from '@/lib/auth';
import { proxy } from '@/proxy';

// La puerta de la app (SPEC D6): quién pasa a cada ruta según las cookies que trae.

const SECRET = 'secreto-de-prueba-0123456789abcdef';
const TOKEN = 'token-de-prueba-0123456789abcdef0';
const PIN = '4321';
const ORIGIN = 'http://localhost';
const DAY_MS = 24 * 60 * 60 * 1000;

const COOKIES = { ninguna: '', ella: '', admin: '', vencida: '', falsas: `${ACCESS_COOKIE}=x; ${ADMIN_COOKIE}=9999999999.x` };
type Who = keyof typeof COOKIES;

beforeAll(async () => {
  COOKIES.ella = `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}`;
  COOKIES.admin = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now())}`;
  COOKIES.vencida = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now() - 31 * DAY_MS)}`;
});

beforeEach(() => {
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  process.env.ADMIN_PIN = PIN;
});

function visit(path: string, who: Who = 'ninguna') {
  return proxy(new NextRequest(`${ORIGIN}${path}`, { headers: { cookie: COOKIES[who] } }));
}

/** 'pasa', '401' o la pantalla que se muestra en su lugar. */
async function outcome(path: string, who: Who): Promise<string> {
  const res = await visit(path, who);
  const rewrite = res.headers.get('x-middleware-rewrite');
  if (rewrite) return new URL(rewrite).pathname;
  return res.headers.get('x-middleware-next') === '1' ? 'pasa' : String(res.status);
}

describe('matriz de rutas por cookies', () => {
  const link = '/sin-acceso';
  const pin = '/fede/ingresar';
  const cases: [path: string, expected: Record<Who, string>][] = [
    ['/', { ninguna: link, ella: 'pasa', admin: link, vencida: link, falsas: link }],
    ['/radio', { ninguna: link, ella: 'pasa', admin: link, vencida: link, falsas: link }],
    ['/api/notes', { ninguna: '401', ella: 'pasa', admin: '401', vencida: '401', falsas: '401' }],
    ['/fede', { ninguna: pin, ella: pin, admin: 'pasa', vencida: pin, falsas: pin }],
    ['/fede/x', { ninguna: pin, ella: pin, admin: 'pasa', vencida: pin, falsas: pin }],
    ['/api/fede/topics', { ninguna: '401', ella: '401', admin: 'pasa', vencida: '401', falsas: '401' }],
    // Las cuatro públicas: las pantallas para entrar y las rutas que las atienden.
    ['/sin-acceso', { ninguna: 'pasa', ella: 'pasa', admin: 'pasa', vencida: 'pasa', falsas: 'pasa' }],
    ['/fede/ingresar', { ninguna: 'pasa', ella: 'pasa', admin: 'pasa', vencida: 'pasa', falsas: 'pasa' }],
    ['/api/access', { ninguna: 'pasa', ella: 'pasa', admin: 'pasa', vencida: 'pasa', falsas: 'pasa' }],
    ['/api/fede/login', { ninguna: 'pasa', ella: 'pasa', admin: 'pasa', vencida: 'pasa', falsas: 'pasa' }],
  ];

  it.each(cases)('%s', async (path, expected) => {
    const got: Record<string, string> = {};
    for (const who of Object.keys(COOKIES) as Who[]) got[who] = await outcome(path, who);
    expect(got).toEqual(expected);
  });
});

describe('link de invitación (?key=)', () => {
  it('con la clave buena deja la cookie y saca solo la clave de la dirección', async () => {
    const res = await visit(`/fede?key=${TOKEN}&otro=1`);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${ORIGIN}/fede?otro=1`);
    expect(res.headers.get('set-cookie')).toContain(`${COOKIES.ella};`);
    expect(res.headers.get('set-cookie')).toContain('HttpOnly');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('con una clave mala también la saca, pero no deja cookie', async () => {
    for (const key of ['mala', '']) {
      const res = await visit(`/?key=${key}`);
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe(`${ORIGIN}/`);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });
});

describe('el redirect de ?key= no sale de la app', () => {
  // El Location puede llegar al navegador sin el origen: una ruta que empieza con dos barras sería otro sitio.
  it.each(['//otro.example/', '///otro.example/', '/\\otro.example/', '/.//otro.example/', '/%5Cotro.example/', '//otro.example//a'])(
    '%s',
    async (path) => {
      const res = await visit(`${path}?key=x`);
      const { pathname } = new URL(res.headers.get('location') ?? '');
      expect(new URL(pathname, 'https://app.example').host).toBe('app.example');
      expect(pathname).not.toMatch(/[\\/]{2}/);
    },
  );
});

describe('servidor mal configurado', () => {
  const bad: [name: string, value: string][] = [
    ['COOKIE_SECRET', ''],
    ['COOKIE_SECRET', 'corto'],
    ['COOKIE_SECRET', 's'.repeat(31)],
    ['APP_ACCESS_TOKEN', ''],
    ['APP_ACCESS_TOKEN', 'a'.repeat(31)],
    ['ADMIN_PIN', ''],
    ['ADMIN_PIN', '123'],
    ['ADMIN_PIN', '12345'],
    ['ADMIN_PIN', 'abcd'],
  ];

  it.each(bad)('con %s = "%s" responde 503 en todas las rutas y no dice cuál falta', async (name, value) => {
    process.env[name] = value;
    for (const path of ['/', '/fede', '/api/notes', '/api/fede/login', '/sin-acceso', `/?key=${TOKEN}`]) {
      const res = await visit(path);
      expect(res.status).toBe(503);
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(await res.text()).not.toMatch(/COOKIE|TOKEN|PIN/i);
    }
  });
});
