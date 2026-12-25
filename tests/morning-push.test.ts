import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendMorningPush } from '@/lib/morning-push';
import { openSupabaseDb, supabaseOverPglite } from './support/pglite-supabase';

// Contra las migraciones reales: el episodio del día, a quién se le manda y qué pasa cuando el envío falla.

const FRIDAY_0730 = new Date('2026-12-25T10:30:00Z');
const A = 'https://web.push.apple.com/telefono-a';
const B = 'https://web.push.apple.com/telefono-b';

let pg: PGlite;
const send = vi.fn<(s: { endpoint: string }, payload: string) => Promise<unknown>>();
const sleep = vi.fn(async () => {});
let lines: string[];

beforeAll(async () => {
  pg = await openSupabaseDb();
}, 60_000);
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec('delete from public.episodes; delete from public.push_subscriptions;');
  send.mockReset().mockResolvedValue({});
  sleep.mockClear();
  lines = [];
});

const episode = (date: string) =>
  pg.query(`insert into public.episodes (publish_date, title, daily_phrase, summary_md, script_json) values ($1, 'Edición viernes', 'Frase', 'Resumen', '{}')`, [date]);
const phone = (endpoint: string) =>
  pg.query('insert into public.push_subscriptions (endpoint, subscription) values ($1, $2)', [endpoint, { endpoint, keys: { p256dh: 'p', auth: 'a' } }]);
const saved = async () => (await pg.query<{ endpoint: string }>('select endpoint from public.push_subscriptions order by endpoint')).rows.map((r) => r.endpoint);
const run = (opts?: { test?: boolean }, now = FRIDAY_0730) =>
  sendMorningPush({ db: supabaseOverPglite(pg).client, send, now: () => now, sleep, log: (l) => lines.push(l) }, opts);
const rejection = (statusCode: number) => Object.assign(new Error('Received unexpected response code'), { statusCode, body: 'cuerpo ajeno' });

describe('aviso de la mañana', () => {
  it('con el episodio de hoy, le llega a cada teléfono con el título', async () => {
    await episode('2026-12-25');
    await phone(A);
    await phone(B);
    expect(await run()).toEqual({ sent: 2, gone: 0 });
    expect(send.mock.calls.map(([s]) => s.endpoint).sort()).toEqual([A, B]);
    expect(JSON.parse(send.mock.calls[0][1])).toEqual({ title: 'Ya está tu episodio de hoy', body: 'Edición viernes', tag: 'episodio-2026-12-25' });
  });

  it('sin episodio de hoy no manda nada, aunque haya de otros días', async () => {
    await episode('2026-12-23');
    await episode('2026-12-28');
    await phone(A);
    expect(await run()).toEqual({ sent: 0, gone: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it('el día es el de Buenos Aires', async () => {
    await episode('2026-12-25');
    await phone(A);
    // En UTC ya es sábado 26.
    expect(await run({}, new Date('2026-12-26T01:00:00Z'))).toEqual({ sent: 1, gone: 0 });
  });

  it('si nadie lo pidió, termina bien sin mandar', async () => {
    await episode('2026-12-25');
    expect(await run()).toEqual({ sent: 0, gone: 0 });
  });

  it('la prueba sale sin episodio y dice que es una prueba', async () => {
    await phone(A);
    expect(await run({ test: true })).toEqual({ sent: 1, gone: 0 });
    expect(JSON.parse(send.mock.calls[0][1]).body).toMatch(/^Prueba/);
  });

  it.each([404, 410])('un %i borra esa suscripción y sigue con las demás', async (status) => {
    await episode('2026-12-25');
    await phone(A);
    await phone(B);
    send.mockImplementation(async (s) => {
      if (s.endpoint === A) throw rejection(status);
    });
    expect(await run()).toEqual({ sent: 1, gone: 1 });
    expect(await saved()).toEqual([B]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([rejection(503), rejection(429), Object.assign(new Error('x'), { code: 'ECONNRESET' })])('reintenta lo pasajero (%s)', async (err) => {
    await episode('2026-12-25');
    await phone(A);
    send.mockRejectedValueOnce(err);
    expect(await run()).toEqual({ sent: 1, gone: 0 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('se rinde después de tres intentos, falla y conserva la suscripción', async () => {
    await episode('2026-12-25');
    await phone(A);
    send.mockRejectedValue(rejection(503));
    await expect(run()).rejects.toThrow('No se pudieron mandar todos los avisos');
    expect(send).toHaveBeenCalledTimes(3);
    expect(await saved()).toEqual([A]);
  });

  it('un 403 (claves mal) falla sin reintentar', async () => {
    await episode('2026-12-25');
    await phone(A);
    send.mockRejectedValue(rejection(403));
    await expect(run()).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual([A]);
  });

  it('el log, que es público, no lleva direcciones, el título ni textos del servicio', async () => {
    await episode('2026-12-25');
    await phone(A);
    await phone(B);
    send.mockRejectedValueOnce(rejection(410)).mockRejectedValue(rejection(403));
    await expect(run()).rejects.toThrow();
    expect(lines.join('\n')).toContain('403');
    expect(lines.join('\n')).not.toMatch(/https:|telefono|Edición|ajeno/);
  });
});
