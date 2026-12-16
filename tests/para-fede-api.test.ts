import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, ADMIN_COOKIE, accessCookieValue, adminCookieValue } from '@/lib/auth';

// Doble de la base: guarda lo que se inserta y devuelve filas por recipient.
type Row = { id: string; content: string; color?: string; author: string; recipient?: string; created_at: string };
const rows: Row[] = [];
function table() {
  const filters: Record<string, unknown> = {};
  let inserted: Row | null = null;
  const q = {
    select: () => q,
    insert: (row: Omit<Row, 'id' | 'created_at'>) => {
      inserted = { id: `n${rows.length + 1}`, created_at: '2026-12-16T00:00:00Z', ...row };
      rows.push(inserted);
      return q;
    },
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return q;
    },
    order: () => q,
    limit: () => q,
    returns: () => q,
    single: async () => ({ data: inserted, error: null }),
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({
        data: rows.filter((r) => Object.entries(filters).every(([k, v]) => (r[k as keyof Row] ?? 'board') === v)),
        error: null,
      }).then(resolve),
  };
  return q;
}
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => ({ from: () => table() }) }));

const notesRoute = await import('@/app/api/notes/route');
const inboxRoute = await import('@/app/api/fede/inbox/route');

const SECRET = 'test-secret';
const TOKEN = 'a'.repeat(32);
const PIN = '4321';

beforeEach(() => {
  rows.length = 0;
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  process.env.ADMIN_PIN = PIN;
});

async function asElla(path: string, body?: unknown) {
  const cookie = `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}`;
  return new NextRequest(`http://localhost${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe('buzón Para Fede por la API', () => {
  it('una nota para Fede no vuelve en la respuesta ni aparece en el tablero', async () => {
    const res = await notesRoute.POST(await asElla('/api/notes', { content: 'para vos', forFede: true }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ sent: true });
    expect(rows).toEqual([expect.objectContaining({ content: 'para vos', author: 'ella', recipient: 'fede' })]);

    const board = await notesRoute.GET(await asElla('/api/notes'));
    expect((await board.json()).notes).toEqual([]);
  });

  it('el buzón responde 401 con la cookie de ella y sin la de admin', async () => {
    const res = await inboxRoute.GET(await asElla('/api/fede/inbox'));
    expect(res.status).toBe(401);
  });

  it('con la sesión de admin, Fede lee su buzón', async () => {
    await notesRoute.POST(await asElla('/api/notes', { content: 'para vos', forFede: true }));
    await notesRoute.POST(await asElla('/api/notes', { content: 'del tablero', color: 'sky' }));
    const cookie = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now())}`;
    const res = await inboxRoute.GET(new NextRequest('http://localhost/api/fede/inbox', { headers: { cookie } }));
    expect(res.status).toBe(200);
    const { notes } = (await res.json()) as { notes: Row[] };
    expect(notes.map((n) => n.content)).toEqual(['para vos']);
  });
});
