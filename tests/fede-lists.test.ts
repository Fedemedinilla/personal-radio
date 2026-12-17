import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, ADMIN_COOKIE, accessCookieValue, adminCookieValue } from '@/lib/auth';
import { KIND_LABELS, usedLabel } from '@/lib/list-labels';
import { RECOMMENDATION_KINDS, TOPIC_MAX_LENGTH } from '@/lib/types';
import { newRecommendationSchema, newTopicSchema } from '@/lib/validation';

// Doble de la base: una tabla en memoria por nombre, con insert, delete y eq.
type Row = Record<string, unknown> & { id: string };
const tables: Record<string, Row[]> = {};
const calls: Array<{ table: string; op: string; order?: unknown }> = [];
let nextId = 1;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function table(name: string) {
  const rows = (tables[name] ??= []);
  const filters: Record<string, unknown> = {};
  let op: 'select' | 'insert' | 'delete' = 'select';
  let inserted: Row | null = null;
  const matching = () => rows.filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v));
  const q = {
    select: () => q,
    insert: (row: Record<string, unknown>) => {
      op = 'insert';
      inserted = { id: uuid(nextId++), ...(name === 'topics' ? { last_used_at: null } : { used_at: null }), ...row };
      rows.push(inserted);
      calls.push({ table: name, op });
      return q;
    },
    delete: () => {
      op = 'delete';
      return q;
    },
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return q;
    },
    order: (col: string, opts: unknown) => {
      calls.push({ table: name, op: 'order', order: { col, opts } });
      return q;
    },
    limit: () => q,
    returns: () => q,
    single: async () => ({ data: inserted, error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      const found = matching();
      if (op === 'delete') {
        for (const r of found) rows.splice(rows.indexOf(r), 1);
        calls.push({ table: name, op });
      }
      return Promise.resolve({ data: found, error: null }).then(resolve);
    },
  };
  return q;
}
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => ({ from: (name: string) => table(name) }) }));

const topicsRoute = await import('@/app/api/fede/topics/route');
const topicRoute = await import('@/app/api/fede/topics/[id]/route');
const recsRoute = await import('@/app/api/fede/recommendations/route');
const recRoute = await import('@/app/api/fede/recommendations/[id]/route');

const SECRET = 'test-secret';
const TOKEN = 'a'.repeat(32);
const PIN = '4321';

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  calls.length = 0;
  nextId = 1;
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  process.env.ADMIN_PIN = PIN;
});

async function req(path: string, opts: { method?: string; body?: unknown; as?: 'admin' | 'ella' | 'nadie' } = {}) {
  const as = opts.as ?? 'admin';
  const headers: Record<string, string> = {};
  if (as === 'admin') headers.cookie = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now())}`;
  if (as === 'ella') headers.cookie = `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest(`http://localhost${path}`, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('esquemas de las listas', () => {
  it('un tema se recorta y no puede quedar vacío ni pasar el tope', () => {
    expect(newTopicSchema.parse({ topic: '  pulpos  ' })).toEqual({ topic: 'pulpos' });
    expect(newTopicSchema.safeParse({ topic: '   ' }).success).toBe(false);
    expect(newTopicSchema.safeParse({ topic: 'x'.repeat(TOPIC_MAX_LENGTH + 1) }).success).toBe(false);
    expect(newTopicSchema.safeParse({ topic: 'x', last_used_at: '2026-01-01' }).success).toBe(false);
  });

  it('una recomendación pide un tipo conocido y guarda la nota vacía como null', () => {
    expect(newRecommendationSchema.parse({ kind: 'book', title: ' Un libro ', note: '  ' })).toEqual({
      kind: 'book',
      title: 'Un libro',
      note: null,
    });
    expect(newRecommendationSchema.parse({ kind: 'song', title: 'Tema' })).toEqual({
      kind: 'song',
      title: 'Tema',
      note: null,
    });
    expect(newRecommendationSchema.safeParse({ kind: 'podcast', title: 'x' }).success).toBe(false);
    expect(newRecommendationSchema.safeParse({ kind: 'film', title: '' }).success).toBe(false);
  });

  it('cada tipo tiene su etiqueta y la fecha de uso sale en hora de Buenos Aires', () => {
    expect(RECOMMENDATION_KINDS.map((k) => KIND_LABELS[k])).toEqual(['Canción', 'Libro', 'Película', 'Lugar']);
    expect(usedLabel(null)).toBe('Sin usar todavía');
    // 02:00 UTC del 4 es todavía el 3 en Buenos Aires.
    expect(usedLabel('2026-12-04T02:00:00Z')).toBe('Usado el 3 de diciembre');
  });
});

describe('API de temas', () => {
  it('sin la sesión de admin responde 401, también con la cookie de ella', async () => {
    for (const as of ['ella', 'nadie'] as const) {
      expect((await topicsRoute.GET(await req('/api/fede/topics', { as }))).status).toBe(401);
      expect((await topicsRoute.POST(await req('/api/fede/topics', { as, body: { topic: 'x' } }))).status).toBe(401);
      expect((await topicRoute.DELETE(await req('/api/fede/topics/x', { as, method: 'DELETE' }), params(uuid(1)))).status).toBe(401);
    }
    expect(calls).toEqual([]);
  });

  it('guarda un tema, lo lista primero el nunca usado y lo borra', async () => {
    const created = await topicsRoute.POST(await req('/api/fede/topics', { body: { topic: ' pulpos ' } }));
    expect(created.status).toBe(201);
    const { topic } = await created.json();
    expect(topic).toEqual({ id: uuid(1), topic: 'pulpos', last_used_at: null });

    const list = await topicsRoute.GET(await req('/api/fede/topics'));
    expect(list.headers.get('cache-control')).toBe('no-store');
    expect((await list.json()).topics).toEqual([topic]);
    expect(calls).toContainEqual({
      table: 'topics',
      op: 'order',
      order: { col: 'last_used_at', opts: { ascending: true, nullsFirst: true } },
    });

    const del = await topicRoute.DELETE(await req(`/api/fede/topics/${topic.id}`, { method: 'DELETE' }), params(topic.id));
    expect(del.status).toBe(204);
    expect(tables.topics).toEqual([]);
  });

  it('un tema inválido da 400 y no llega a la base', async () => {
    const res = await topicsRoute.POST(await req('/api/fede/topics', { body: { topic: '' } }));
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('borrar algo que no existe o con un id que no es uuid da 404', async () => {
    const missing = await topicRoute.DELETE(await req('/api/fede/topics/x', { method: 'DELETE' }), params(uuid(99)));
    expect(missing.status).toBe(404);
    const bad = await topicRoute.DELETE(await req('/api/fede/topics/x', { method: 'DELETE' }), params('1 or 1=1'));
    expect(bad.status).toBe(404);
  });
});

describe('API de recomendaciones', () => {
  it('sin la sesión de admin responde 401', async () => {
    const res = await recsRoute.POST(await req('/api/fede/recommendations', { as: 'ella', body: { kind: 'book', title: 'x' } }));
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('guarda solo las columnas del esquema, lista y borra', async () => {
    const created = await recsRoute.POST(
      await req('/api/fede/recommendations', { body: { kind: 'place', title: 'Una plaza', note: 'a la tarde' } }),
    );
    expect(created.status).toBe(201);
    const { recommendation } = await created.json();
    expect(recommendation).toEqual({ id: uuid(1), kind: 'place', title: 'Una plaza', note: 'a la tarde', used_at: null });

    const list = await recsRoute.GET(await req('/api/fede/recommendations'));
    expect((await list.json()).recommendations).toEqual([recommendation]);

    const del = await recRoute.DELETE(
      await req(`/api/fede/recommendations/${recommendation.id}`, { method: 'DELETE' }),
      params(recommendation.id),
    );
    expect(del.status).toBe(204);
    expect(tables.recommendations).toEqual([]);
  });

  it('un campo de más da 400: no se puede marcar used_at desde el formulario', async () => {
    const res = await recsRoute.POST(
      await req('/api/fede/recommendations', { body: { kind: 'film', title: 'x', used_at: '2026-01-01' } }),
    );
    expect(res.status).toBe(400);
  });

  it('borrar un tema no toca las recomendaciones', async () => {
    await recsRoute.POST(await req('/api/fede/recommendations', { body: { kind: 'book', title: 'x' } }));
    const id = uuid(1);
    const res = await topicRoute.DELETE(await req(`/api/fede/topics/${id}`, { method: 'DELETE' }), params(id));
    expect(res.status).toBe(404);
    expect(tables.recommendations).toHaveLength(1);
  });
});
