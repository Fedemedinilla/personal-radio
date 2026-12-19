import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EPISODES_LIMIT, listPublishedEpisodes } from '@/lib/episodes';
import { SIGNED_URL_SECONDS } from '@/lib/episode-storage';
import { summaryBlocks } from '@/lib/summary';
import { openSupabaseDb, supabaseOverPglite } from './support/pglite-supabase';

// La ruta no tiene que tocar la base sin la cookie del link.
vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: () => {
    throw new Error('la ruta no debería llegar a la base sin acceso');
  },
}));

let db: PGlite;
beforeAll(async () => {
  db = await openSupabaseDb();
});
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec('truncate public.episodes cascade');
});

/** La base de los tests más un Storage falso que firma por lote. */
function client(fail = false) {
  const signed: { paths: string[]; expiresIn: number }[] = [];
  const base = supabaseOverPglite(db).client as unknown as Record<string, unknown>;
  const storage = {
    from: (bucket: string) => ({
      async createSignedUrls(paths: string[], expiresIn: number) {
        signed.push({ paths, expiresIn });
        if (fail) return { data: null, error: { message: 'storage caído' } };
        return {
          data: paths.map((path) => ({ path, error: null, signedUrl: `https://storage.invalid/${bucket}/${path}?token=t` })),
          error: null,
        };
      },
    }),
  };
  return { db: { ...base, storage } as unknown as SupabaseClient, signed };
}

async function episode(date: string, audio: boolean, title = `Edición ${date}`) {
  await db.query(
    `insert into public.episodes (publish_date, title, daily_phrase, summary_md, script_json, audio_path, duration_sec)
     values ($1, $2, 'Frase', '- uno', $3, $4, $5)`,
    [date, title, JSON.stringify({ secreto: 'el guion entero' }), audio ? `episodes/${date}.mp3` : null, audio ? 300 : null],
  );
}

describe('listPublishedEpisodes', () => {
  it('trae los publicados hasta hoy, el más nuevo primero, sin el de mañana', async () => {
    await episode('2027-01-15', true);
    await episode('2027-01-18', true);
    await episode('2027-01-20', true); // se generó anoche: sale recién el miércoles
    const c = client();
    const list = await listPublishedEpisodes(c.db, '2027-01-18');
    expect(list.map((e) => e.publish_date)).toEqual(['2027-01-18', '2027-01-15']);
  });

  it('firma el audio en un solo pedido y nunca devuelve el guion ni la ruta', async () => {
    await episode('2027-01-15', true);
    await episode('2027-01-18', false);
    const c = client();
    const [today, before] = await listPublishedEpisodes(c.db, '2027-01-18');
    expect(c.signed).toEqual([{ paths: ['episodes/2027-01-15.mp3'], expiresIn: SIGNED_URL_SECONDS }]);
    expect(today).toEqual({
      id: expect.any(String) as string,
      publish_date: '2027-01-18',
      title: 'Edición 2027-01-18',
      daily_phrase: 'Frase',
      summary_md: '- uno',
      duration_sec: null,
      audio_url: null,
    });
    expect(before?.audio_url).toBe('https://storage.invalid/episodes-audio/episodes/2027-01-15.mp3?token=t');
    expect(JSON.stringify([today, before])).not.toMatch(/secreto|script_json|audio_path/);
  });

  it('si Storage falla, los episodios salen igual, sin audio', async () => {
    await episode('2027-01-18', true);
    const [ep] = await listPublishedEpisodes(client(true).db, '2027-01-18');
    expect(ep?.audio_url).toBeNull();
    expect(ep?.title).toBe('Edición 2027-01-18');
  });

  it(`trae como mucho ${EPISODES_LIMIT}`, async () => {
    for (let d = 1; d <= EPISODES_LIMIT + 3; d++) await episode(`2027-01-${String(d).padStart(2, '0')}`, false);
    expect(await listPublishedEpisodes(client().db, '2027-01-31')).toHaveLength(EPISODES_LIMIT);
  });
});

describe('summaryBlocks', () => {
  it('arma viñetas y párrafos como texto, sin HTML', () => {
    expect(summaryBlocks('Hoy, en corto.\n\n- El **clima**.\n* Tus notas\n\nY un cierre.')).toEqual([
      { kind: 'p', text: 'Hoy, en corto.' },
      { kind: 'list', items: ['El clima.', 'Tus notas'] },
      { kind: 'p', text: 'Y un cierre.' },
    ]);
    expect(summaryBlocks('<img src=x onerror=alert(1)>')).toEqual([{ kind: 'p', text: '<img src=x onerror=alert(1)>' }]);
    expect(summaryBlocks('  \n ')).toEqual([]);
  });
});

describe('GET /api/episodes', () => {
  it('sin la cookie del link responde 401 y no toca la base', async () => {
    process.env.COOKIE_SECRET = 'test-secret';
    process.env.APP_ACCESS_TOKEN = 'a'.repeat(32);
    const { GET } = await import('@/app/api/episodes/route');
    const res = await GET(new NextRequest('http://localhost/api/episodes'));
    expect(res.status).toBe(401);
  });
});
