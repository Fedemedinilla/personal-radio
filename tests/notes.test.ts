import type { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, accessCookieValue } from '@/lib/auth';
import { deriveKey, newCode, openNote, sealCheck, sealNote, type NoteKey } from '@/lib/vault';
import { openSupabaseDb, supabaseOverPglite, type FakeSupabase } from './support/pglite-supabase';

// Las rutas de las notas contra las migraciones reales (PGlite), con notas cifradas de verdad.
let db: PGlite;
let supabase: FakeSupabase;
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => supabase.client }));

const notesRoute = await import('@/app/api/notes/route');
const noteRoute = await import('@/app/api/notes/[id]/route');
const vaultRoute = await import('@/app/api/notes/vault/route');

const SECRET = 'test-secret';
const TOKEN = 'a'.repeat(32);
const VAULT = '00000000-0000-4000-8000-000000000001';
const OTHER_VAULT = '00000000-0000-4000-8000-000000000002';
const ID = '00000000-0000-4000-8000-00000000000a';
const body = { content: 'Comprar hilo verde', color: 'sage', status: 'pending' };

beforeAll(async () => {
  db = await openSupabaseDb();
  supabase = supabaseOverPglite(db);
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
}, 60_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec('truncate public.note_vault cascade');
});

async function req(method: string, path: string, json?: unknown, cookie = true) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie: `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}` } : {}),
      ...(json ? { 'content-type': 'application/json' } : {}),
    },
    body: json ? JSON.stringify(json) : undefined,
  });
}
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const list = async () => (await (await notesRoute.GET(await req('GET', '/api/notes'))).json()) as { vault: unknown; notes: { id: string; payload: string }[] };

async function start(id = VAULT): Promise<NoteKey> {
  const key = await deriveKey(newCode(), id);
  const res = await vaultRoute.POST(await req('POST', '/api/notes/vault', { id, key_check: await sealCheck(key) }));
  expect(res.status).toBe(204);
  return key;
}
const post = async (key: NoteKey, id = ID) =>
  notesRoute.POST(await req('POST', '/api/notes', { id, vault_id: key.vaultId, payload: await sealNote(key, id, body) }));

describe('notas cifradas por la API', () => {
  it('sin clave creada no hay notas', async () => {
    expect(await list()).toEqual({ vault: null, notes: [] });
  });

  it('se guarda, se cambia y se borra; en la base no queda nada legible', async () => {
    const key = await start();
    expect((await post(key)).status).toBe(204);
    const stored = JSON.stringify([(await db.query('select * from public.private_notes')).rows, (await db.query('select * from public.note_vault')).rows]);
    expect(stored).not.toMatch(/Comprar|sage|pending/);

    const { notes } = await list();
    expect(await openNote(key, ID, notes[0]?.payload ?? '')).toEqual(body);

    const payload = await sealNote(key, ID, { ...body, status: 'done' });
    expect((await noteRoute.PUT(await req('PUT', `/api/notes/${ID}`, { payload }), at(ID))).status).toBe(204);
    expect((await list()).notes).toEqual([{ id: ID, payload }]);

    expect((await noteRoute.DELETE(await req('DELETE', `/api/notes/${ID}`), at(ID))).status).toBe(204);
    expect((await list()).notes).toEqual([]);
    expect((await noteRoute.DELETE(await req('DELETE', `/api/notes/${ID}`), at(ID))).status).toBe(404);
    expect((await noteRoute.PUT(await req('PUT', `/api/notes/${ID}`, { payload }), at(ID))).status).toBe(404);
  });

  it('una nota sin cifrar no entra', async () => {
    await start();
    const sent = [
      { content: 'Comprar pan', color: 'sage' },
      { id: ID, vault_id: VAULT, payload: 'Comprar hilo verde para el pulpo que estoy tejiendo' },
      { id: ID, vault_id: VAULT, payload: 'A'.repeat(60), content: 'Comprar pan' },
      { id: ID, vault_id: VAULT, payload: 'A'.repeat(6001) },
    ];
    for (const json of sent) expect((await notesRoute.POST(await req('POST', '/api/notes', json))).status).toBe(400);
    expect((await list()).notes).toEqual([]);
  });

  it('una segunda clave no pisa a la primera, y borrar pide la que está', async () => {
    const key = await start();
    await post(key);
    const second = await deriveKey(newCode(), OTHER_VAULT);
    const json = { id: OTHER_VAULT, key_check: await sealCheck(second) };
    expect((await vaultRoute.POST(await req('POST', '/api/notes/vault', json))).status).toBe(409);
    expect((await vaultRoute.DELETE(await req('DELETE', '/api/notes/vault', { id: OTHER_VAULT }))).status).toBe(409);
    expect((await list()).notes).toHaveLength(1);
  });

  it('empezar de nuevo borra las notas viejas, y el teléfono con la clave anterior no puede sumar', async () => {
    const old = await start();
    await post(old);
    expect((await vaultRoute.DELETE(await req('DELETE', '/api/notes/vault', { id: VAULT }))).status).toBe(204);
    expect(await list()).toEqual({ vault: null, notes: [] });
    await start(OTHER_VAULT);
    expect((await post(old)).status).toBe(409);
  });

  it('sin la cookie del link, todo responde 401', async () => {
    const all = [
      notesRoute.GET(await req('GET', '/api/notes', undefined, false)),
      notesRoute.POST(await req('POST', '/api/notes', {}, false)),
      noteRoute.PUT(await req('PUT', `/api/notes/${ID}`, {}, false), at(ID)),
      noteRoute.DELETE(await req('DELETE', `/api/notes/${ID}`, undefined, false), at(ID)),
      vaultRoute.POST(await req('POST', '/api/notes/vault', {}, false)),
      vaultRoute.DELETE(await req('DELETE', '/api/notes/vault', {}, false)),
    ];
    for (const res of await Promise.all(all)) expect(res.status).toBe(401);
  });
});
