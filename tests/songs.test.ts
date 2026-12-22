import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, ADMIN_COOKIE, accessCookieValue, adminCookieValue } from '@/lib/auth';
import { SIGNED_URL_SECONDS } from '@/lib/episode-storage';
import {
  SONGS_BUCKET,
  SONG_MAX_BYTES,
  createSongUpload,
  deleteSong,
  listReadySongs,
  listSongs,
  markSongReady,
  reorderSongs,
  songAudioPath,
} from '@/lib/songs';
import { newSongSchema, songOrderSchema, songReadySchema } from '@/lib/validation';
import { openSupabaseDb, supabaseOverPglite } from './support/pglite-supabase';

// --- La base y un Storage falso --------------------------------------------------------------------

let db: PGlite;
beforeAll(async () => {
  db = await openSupabaseDb();
});
afterAll(async () => {
  await db.close();
});

interface FakeStorage {
  /** Lo que el navegador «subió» con la dirección firmada. */
  uploaded: Map<string, { size: number; contentType: string }>;
  calls: string[];
  failSigning: boolean;
  failRemove: boolean;
  /** Algo que pasa justo mientras se consulta el archivo, para armar carreras. */
  duringInfo: (() => Promise<unknown>) | null;
}

const storage: FakeStorage = { uploaded: new Map(), calls: [], failSigning: false, failRemove: false, duringInfo: null };

function client(): SupabaseClient {
  const base = supabaseOverPglite(db).client as unknown as Record<string, unknown>;
  const s = {
    from: (bucket: string) => ({
      async createSignedUploadUrl(path: string) {
        storage.calls.push(`sign-upload ${bucket}/${path}`);
        if (storage.failSigning) return { data: null, error: { message: 'storage caído' } };
        return { data: { signedUrl: `https://storage.invalid/upload/${bucket}/${path}?token=tok`, token: 'tok', path }, error: null };
      },
      async info(path: string) {
        storage.calls.push(`info ${bucket}/${path}`);
        await storage.duringInfo?.();
        const f = storage.uploaded.get(`${bucket}/${path}`);
        if (!f) return { data: null, error: { message: 'Object not found', status: 404 } };
        return { data: { name: path, size: f.size, contentType: f.contentType }, error: null };
      },
      async remove(paths: string[]) {
        storage.calls.push(`remove ${bucket}/${paths.join(',')}`);
        if (storage.failRemove) return { data: null, error: { message: 'storage caído' } };
        for (const p of paths) storage.uploaded.delete(`${bucket}/${p}`);
        return { data: [], error: null };
      },
      async createSignedUrls(paths: string[], expiresIn: number) {
        storage.calls.push(`sign ${bucket} ${expiresIn}`);
        return { data: paths.map((path) => ({ path, error: null, signedUrl: `https://storage.invalid/${bucket}/${path}?t=1` })), error: null };
      },
    }),
  };
  return { ...base, storage: s } as unknown as SupabaseClient;
}

let current: SupabaseClient;
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: () => current }));

beforeEach(async () => {
  await db.exec('truncate public.songs');
  storage.uploaded.clear();
  storage.calls.length = 0;
  storage.failSigning = false;
  storage.failRemove = false;
  storage.duringInfo = null;
  current = client();
  process.env.COOKIE_SECRET = SECRET;
  process.env.APP_ACCESS_TOKEN = TOKEN;
  process.env.ADMIN_PIN = PIN;
});

/** Lo que hace el navegador después de pedir la dirección: sube el MP3. */
function browserUploads(path: string, size = 5_000_000, contentType = 'audio/mpeg') {
  storage.uploaded.set(`${SONGS_BUCKET}/${path}`, { size, contentType });
}

async function readySong(title: string, duration = 180) {
  const { song, upload } = await createSongUpload(current, { title, note: null, size_bytes: 1000 });
  browserUploads(upload.path);
  await markSongReady(current, song.id, duration);
  return song;
}

// --- Esquemas ------------------------------------------------------------------------------------

describe('esquemas de canciones', () => {
  it('pide título, deja la nota opcional y no acepta archivos vacíos ni de más de 20 MB', () => {
    expect(newSongSchema.parse({ title: '  Canción del mate ', note: '', size_bytes: 10 })).toEqual({
      title: 'Canción del mate',
      note: null,
      size_bytes: 10,
    });
    expect(newSongSchema.safeParse({ title: '', size_bytes: 10 }).success).toBe(false);
    expect(newSongSchema.safeParse({ title: 'x', size_bytes: 0 }).success).toBe(false);
    expect(newSongSchema.safeParse({ title: 'x', size_bytes: SONG_MAX_BYTES + 1 }).success).toBe(false);
    expect(newSongSchema.safeParse({ title: 'x', size_bytes: 10, status: 'ready' }).success).toBe(false);
  });

  it('la duración es un entero positivo y el orden, una lista de ids sin repetir', () => {
    expect(songReadySchema.parse({ duration_sec: 184.6 })).toEqual({ duration_sec: 185 });
    expect(songReadySchema.safeParse({ duration_sec: 0 }).success).toBe(false);
    const a = '00000000-0000-4000-8000-000000000001';
    expect(songOrderSchema.safeParse({ ids: [a, a] }).success).toBe(false);
    expect(songOrderSchema.safeParse({ ids: ['no-es-uuid'] }).success).toBe(false);
  });
});

// --- La lógica -----------------------------------------------------------------------------------

describe('subida en dos pasos', () => {
  it('crea la canción pendiente al final de la lista y firma la subida a songs/<id>.mp3', async () => {
    const first = await readySong('Primera');
    const { song, upload } = await createSongUpload(current, { title: 'Segunda', note: 'la hice un domingo', size_bytes: 1000 });
    expect(song.status).toBe('pending');
    expect(song.position).toBeGreaterThan(first.position);
    expect(upload.path).toBe(songAudioPath(song.id));
    expect(upload.url).toMatch(/^https:\/\/storage\.invalid\/upload\/songs-audio\//);
    expect(storage.calls).toContain(`sign-upload songs-audio/songs/${song.id}.mp3`);
  });

  it('si Storage no firma, no deja una canción colgada', async () => {
    storage.failSigning = true;
    await expect(createSongUpload(current, { title: 'X', note: null, size_bytes: 10 })).rejects.toThrow();
    expect(await listSongs(current)).toEqual([]);
  });

  it('marcarla lista pide que el MP3 esté subido; sin archivo, o si no es MP3, no pasa', async () => {
    const { song, upload } = await createSongUpload(current, { title: 'X', note: null, size_bytes: 10 });
    expect(await markSongReady(current, song.id, 120)).toBe('not_uploaded');
    browserUploads(upload.path, 10, 'audio/wav');
    expect(await markSongReady(current, song.id, 120)).toBe('not_uploaded');
    browserUploads(upload.path);
    expect(await markSongReady(current, song.id, 120)).toBe('ready');
    const [saved] = await listSongs(current);
    expect(saved).toMatchObject({ status: 'ready', duration_sec: 120 });
    expect(await markSongReady(current, '00000000-0000-4000-8000-000000000999', 120)).toBe('not_found');
  });
});

describe('subida que termina después de borrar la canción', () => {
  it('confirmarla da not_found y no deja el MP3 huérfano', async () => {
    const { song, upload } = await createSongUpload(current, { title: 'X', note: null, size_bytes: 10 });
    await deleteSong(current, song.id);
    browserUploads(upload.path); // la firma vale 2 horas: el PUT tardío entra igual
    expect(await markSongReady(current, song.id, 120)).toBe('not_found');
    expect(storage.uploaded.size).toBe(0);
  });

  it('si se borra mientras se confirma, tampoco responde lista ni deja el MP3', async () => {
    const { song, upload } = await createSongUpload(current, { title: 'X', note: null, size_bytes: 10 });
    storage.duringInfo = async () => {
      await deleteSong(current, song.id);
      browserUploads(upload.path);
    };
    expect(await markSongReady(current, song.id, 120)).toBe('not_found');
    expect(storage.uploaded.size).toBe(0);
  });

  it('si Storage no puede limpiar el huérfano, responde not_found igual', async () => {
    storage.failRemove = true;
    expect(await markSongReady(current, '00000000-0000-4000-8000-000000000999', 120)).toBe('not_found');
  });

  it('nunca borra el MP3 de una canción que tiene fila', async () => {
    const song = await readySong('Uno');
    const { song: wrong, upload } = await createSongUpload(current, { title: 'X', note: null, size_bytes: 10 });
    browserUploads(upload.path, 10, 'audio/wav');
    expect(await markSongReady(current, song.id, 200)).toBe('ready');
    expect(await markSongReady(current, wrong.id, 120)).toBe('not_uploaded');
    // Una lectura que falla no es lo mismo que una fila que no está.
    await expect(markSongReady(current, 'no-es-uuid', 120)).rejects.toThrow();
    expect(storage.calls.filter((c) => c.startsWith('remove'))).toEqual([]);
    expect(storage.uploaded.size).toBe(2);
  });
});

describe('lo que ve ella', () => {
  it('solo las listas, en orden, con la dirección firmada y sin la ruta', async () => {
    await readySong('Uno');
    await createSongUpload(current, { title: 'A medio subir', note: null, size_bytes: 10 });
    await readySong('Dos');
    const songs = await listReadySongs(current);
    expect(songs.map((s) => s.title)).toEqual(['Uno', 'Dos']);
    expect(songs[0]?.audio_url).toMatch(/^https:\/\/storage\.invalid\/songs-audio\/songs\//);
    expect(Object.keys(songs[0] ?? {}).sort()).toEqual(['audio_url', 'duration_sec', 'id', 'note', 'title']);
    expect(storage.calls).toContain(`sign songs-audio ${SIGNED_URL_SECONDS}`);
  });

  it('sin canciones no le pide nada a Storage', async () => {
    expect(await listReadySongs(current)).toEqual([]);
    expect(storage.calls).toEqual([]);
  });
});

describe('borrar y ordenar', () => {
  it('borrar saca la fila y el MP3; algo que no existe da false', async () => {
    const song = await readySong('Uno');
    expect(await deleteSong(current, song.id)).toBe(true);
    expect(storage.calls).toContain(`remove songs-audio/songs/${song.id}.mp3`);
    expect(await listSongs(current)).toEqual([]);
    expect(await deleteSong(current, song.id)).toBe(false);
  });

  it('si Storage no borra el MP3, falla y la canción sigue en la lista para reintentar', async () => {
    const song = await readySong('Uno');
    storage.failRemove = true;
    await expect(deleteSong(current, song.id)).rejects.toThrow();
    expect((await listSongs(current)).map((s) => s.id)).toEqual([song.id]);

    storage.failRemove = false;
    expect(await deleteSong(current, song.id)).toBe(true);
    expect(await listSongs(current)).toEqual([]);
    expect(storage.uploaded.size).toBe(0);
  });

  it('si la base no borra la fila, falla; el reintento anda aunque el MP3 ya no esté', async () => {
    const song = await readySong('Uno');
    const failedDelete = { eq: async () => ({ data: null, error: { message: 'base caída' } }) };
    const broken = {
      storage: current.storage,
      from: (table: string) => ({ ...current.from(table), delete: () => failedDelete }),
    } as unknown as SupabaseClient;
    await expect(deleteSong(broken, song.id)).rejects.toThrow('base caída');
    expect((await listSongs(current)).map((s) => s.id)).toEqual([song.id]);
    expect(storage.uploaded.size).toBe(0);

    expect(await deleteSong(current, song.id)).toBe(true);
    expect(await listSongs(current)).toEqual([]);
  });

  it('borra también una pendiente sin MP3 y no toca los archivos de las demás', async () => {
    const other = await readySong('Otra');
    const { song } = await createSongUpload(current, { title: 'A medio subir', note: null, size_bytes: 10 });
    expect(await deleteSong(current, song.id)).toBe(true);
    expect((await listSongs(current)).map((s) => s.id)).toEqual([other.id]);
    expect([...storage.uploaded.keys()]).toEqual([`${SONGS_BUCKET}/${songAudioPath(other.id)}`]);
  });

  it('el orden nuevo queda tal cual, también para ella', async () => {
    const a = await readySong('A');
    const b = await readySong('B');
    const c = await readySong('C');
    await reorderSongs(current, [c.id, a.id, b.id]);
    expect((await listReadySongs(current)).map((s) => s.title)).toEqual(['C', 'A', 'B']);
  });
});

// --- Las rutas -----------------------------------------------------------------------------------

const SECRET = 'test-secret';
const TOKEN = 'a'.repeat(32);
const PIN = '4321';

const fedeSongs = await import('@/app/api/fede/songs/route');
const fedeSong = await import('@/app/api/fede/songs/[id]/route');
const fedeReady = await import('@/app/api/fede/songs/[id]/ready/route');
const fedeOrder = await import('@/app/api/fede/songs/order/route');
const herSongs = await import('@/app/api/songs/route');

async function req(path: string, opts: { method?: string; body?: unknown; as?: 'admin' | 'ella' | 'nadie' } = {}) {
  const as = opts.as ?? 'admin';
  const headers: Record<string, string> = {};
  if (as === 'admin') headers.cookie = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now())}`;
  if (as === 'ella') headers.cookie = `${ACCESS_COOKIE}=${await accessCookieValue(SECRET, TOKEN)}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest(`http://localhost${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('API de /fede para canciones', () => {
  it('sin la sesión de admin responde 401, también con la cookie de ella, y no toca la base', async () => {
    for (const as of ['ella', 'nadie'] as const) {
      expect((await fedeSongs.GET(await req('/api/fede/songs', { as }))).status).toBe(401);
      expect((await fedeSongs.POST(await req('/api/fede/songs', { as, method: 'POST', body: { title: 'x', size_bytes: 1 } }))).status).toBe(401);
      const id = '00000000-0000-4000-8000-000000000001';
      expect((await fedeSong.DELETE(await req(`/api/fede/songs/${id}`, { as, method: 'DELETE' }), params(id))).status).toBe(401);
      expect((await fedeReady.POST(await req(`/api/fede/songs/${id}/ready`, { as, method: 'POST', body: { duration_sec: 1 } }), params(id))).status).toBe(401);
      expect((await fedeOrder.PUT(await req('/api/fede/songs/order', { as, method: 'PUT', body: { ids: [id] } }))).status).toBe(401);
    }
    expect(storage.calls).toEqual([]);
    expect(await listSongs(current)).toEqual([]);
  });

  it('el recorrido completo: pedir la subida, subir, confirmar, listar, ordenar y borrar', async () => {
    const created = await fedeSongs.POST(await req('/api/fede/songs', { method: 'POST', body: { title: 'Canción del mate', size_bytes: 5_000_000 } }));
    expect(created.status).toBe(201);
    const { song, upload } = (await created.json()) as { song: { id: string }; upload: { url: string; path: string } };
    expect(upload.url).toContain('token=');

    // Antes de subir, confirmar da 409.
    expect((await fedeReady.POST(await req(`/api/fede/songs/${song.id}/ready`, { method: 'POST', body: { duration_sec: 180 } }), params(song.id))).status).toBe(409);
    browserUploads(upload.path);
    expect((await fedeReady.POST(await req(`/api/fede/songs/${song.id}/ready`, { method: 'POST', body: { duration_sec: 180 } }), params(song.id))).status).toBe(200);

    const listed = (await (await fedeSongs.GET(await req('/api/fede/songs'))).json()) as { songs: { id: string; status: string }[] };
    expect(listed.songs).toEqual([expect.objectContaining({ id: song.id, status: 'ready' })]);

    expect((await fedeOrder.PUT(await req('/api/fede/songs/order', { method: 'PUT', body: { ids: [song.id] } }))).status).toBe(204);
    expect((await fedeSong.DELETE(await req(`/api/fede/songs/${song.id}`, { method: 'DELETE' }), params(song.id))).status).toBe(204);
    expect((await fedeSong.DELETE(await req(`/api/fede/songs/${song.id}`, { method: 'DELETE' }), params(song.id))).status).toBe(404);
  });

  it('si Storage no borra el MP3, el DELETE da 500 y la canción sigue en la lista', async () => {
    const song = await readySong('Uno');
    storage.failRemove = true;
    const res = await fedeSong.DELETE(await req(`/api/fede/songs/${song.id}`, { method: 'DELETE' }), params(song.id));
    expect(res.status).toBe(500);
    expect((await listSongs(current)).map((s) => s.id)).toEqual([song.id]);
  });

  it('un archivo de más de 20 MB o un campo de más da 400 y no firma nada', async () => {
    expect((await fedeSongs.POST(await req('/api/fede/songs', { method: 'POST', body: { title: 'x', size_bytes: SONG_MAX_BYTES + 1 } }))).status).toBe(400);
    expect((await fedeSongs.POST(await req('/api/fede/songs', { method: 'POST', body: { title: 'x', size_bytes: 1, audio_path: 'songs/otro.mp3' } }))).status).toBe(400);
    expect(storage.calls).toEqual([]);
  });

  it('un id que no es uuid da 404', async () => {
    expect((await fedeSong.DELETE(await req('/api/fede/songs/abc', { method: 'DELETE' }), params('abc'))).status).toBe(404);
    expect((await fedeReady.POST(await req('/api/fede/songs/abc/ready', { method: 'POST', body: { duration_sec: 1 } }), params('abc'))).status).toBe(404);
  });
});

describe('GET /api/songs (ella)', () => {
  it('sin la cookie del link responde 401; con la de admin sola, también', async () => {
    expect((await herSongs.GET(await req('/api/songs', { as: 'nadie' }))).status).toBe(401);
    expect((await herSongs.GET(await req('/api/songs', { as: 'admin' }))).status).toBe(401);
  });

  it('con la cookie del link trae las listas, sin caché', async () => {
    await readySong('Uno');
    const res = await herSongs.GET(await req('/api/songs', { as: 'ella' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { songs: { title: string }[] };
    expect(body.songs.map((s) => s.title)).toEqual(['Uno']);
  });
});
