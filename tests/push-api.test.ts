import { createECDH } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, accessCookieValue } from '@/lib/auth';
import { openSupabaseDb, supabaseOverPglite } from './support/pglite-supabase';

let pg: PGlite;
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => supabaseOverPglite(pg).client }));
const { GET, POST, DELETE } = await import('@/app/api/push/route');

const SECRET = 'secreto-de-prueba-0123456789abcdef';
const TOKEN = 'token-de-prueba-0123456789abcdef0';
const ENDPOINT = 'https://web.push.apple.com/abc';
const key = (bytes: number, fill = 1) => Buffer.alloc(bytes, fill).toString('base64url');
const P256DH = createECDH('prime256v1').generateKeys('base64url');
const subscription = (endpoint = ENDPOINT, auth = key(16), p256dh = P256DH) => ({ endpoint, keys: { p256dh, auth } });

beforeAll(async () => {
  pg = await openSupabaseDb();
}, 60_000);
afterAll(() => pg.close());
beforeEach(async () => {
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  await pg.exec('delete from public.push_subscriptions');
});

async function request(method: string, body?: unknown, access = true) {
  return new NextRequest('http://localhost/api/push', {
    method,
    headers: {
      ...(access ? { cookie: `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const rows = async () => (await pg.query<{ endpoint: string; subscription: unknown }>('select endpoint, subscription from public.push_subscriptions')).rows;

describe('/api/push', () => {
  it('sin la cookie del link responde 401 y no guarda nada', async () => {
    expect((await GET(await request('GET', undefined, false))).status).toBe(401);
    expect((await POST(await request('POST', subscription(), false))).status).toBe(401);
    expect((await DELETE(await request('DELETE', { endpoint: ENDPOINT }, false))).status).toBe(401);
    expect(await rows()).toEqual([]);
  });

  it('da la clave pública, o null si no está cargada', async () => {
    expect(await (await GET(await request('GET'))).json()).toEqual({ publicKey: null });
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'publica\n';
    expect(await (await GET(await request('GET'))).json()).toEqual({ publicKey: 'publica' });
  });

  it('guarda la suscripción una sola vez, con las claves más nuevas', async () => {
    expect((await POST(await request('POST', { ...subscription(), expirationTime: null }))).status).toBe(204);
    expect((await POST(await request('POST', subscription(ENDPOINT, key(16, 2))))).status).toBe(204);
    expect(await rows()).toEqual([{ endpoint: ENDPOINT, subscription: subscription(ENDPOINT, key(16, 2)) }]);
  });

  it('la borra', async () => {
    await POST(await request('POST', subscription()));
    expect((await DELETE(await request('DELETE', { endpoint: ENDPOINT }))).status).toBe(204);
    expect(await rows()).toEqual([]);
  });

  it.each([
    'http://web.push.apple.com/abc',
    'https://web.push.apple.com:8443/abc',
    'https://web.push.apple.com.otro.example/abc',
    'https://push.apple.com@otro.example/abc',
    'https://otro.example/web.push.apple.com',
    'https://localhost/abc',
    'cualquier cosa',
  ])('rechaza la dirección %s', async (endpoint) => {
    expect((await POST(await request('POST', subscription(endpoint)))).status).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-by3p.notify.windows.com/w/?token=abc',
  ])('acepta %s', async (endpoint) => {
    expect((await POST(await request('POST', subscription(endpoint)))).status).toBe(204);
  });

  it('con diez teléfonos no entra otro, pero los que están se actualizan', async () => {
    for (let i = 0; i < 10; i++) expect((await POST(await request('POST', subscription(`${ENDPOINT}${i}`)))).status).toBe(204);
    expect((await POST(await request('POST', subscription()))).status).toBe(409);
    expect((await POST(await request('POST', subscription(`${ENDPOINT}0`)))).status).toBe(204);
    expect(await rows()).toHaveLength(10);
  });

  it('rechaza claves que no sirven para cifrar', async () => {
    expect((await POST(await request('POST', subscription(ENDPOINT, key(16), key(65, 4))))).status).toBe(400);
    expect((await POST(await request('POST', subscription(ENDPOINT, key(15))))).status).toBe(400);
  });
});
