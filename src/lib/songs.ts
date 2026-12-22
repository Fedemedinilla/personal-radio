import type { SupabaseClient } from '@supabase/supabase-js';
import { SIGNED_URL_SECONDS } from './episode-storage';
import type { NewSongInput, Song, SongView } from './types';

export { SONG_MAX_BYTES } from './types';

// «Tus canciones» (radio-8): las canciones que Federico sube desde /fede y ella escucha en Radio.
// El MP3 no pasa por Vercel, que corta los pedidos de más de 4,5 MB: el servidor firma una
// dirección de subida y el navegador sube directo a Storage. Recién cuando el archivo está, la
// canción pasa a lista y ella la ve.
export const SONGS_BUCKET = 'songs-audio';
export const SONGS_LIMIT = 200;
const SONG_COLUMNS = 'id, title, note, duration_sec, position, status, created_at';

export function songAudioPath(id: string): string {
  return `songs/${id}.mp3`;
}

export interface SongUpload {
  song: Song;
  upload: { url: string; path: string };
}

/** Todas, también las pendientes, en el orden de la playlist. Para /fede. */
export async function listSongs(db: SupabaseClient): Promise<Song[]> {
  const { data, error } = await db
    .from('songs')
    .select(SONG_COLUMNS)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(SONGS_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as Song[];
}

async function nextPosition(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.from('songs').select('position').order('position', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const top = (data as { position: number }[] | null)?.[0]?.position;
  return top === undefined ? 0 : top + 1;
}

/** Crea la canción pendiente al final y firma la subida. Si Storage no firma, la borra. */
export async function createSongUpload(db: SupabaseClient, input: NewSongInput): Promise<SongUpload> {
  const id = crypto.randomUUID();
  const path = songAudioPath(id);
  const { data, error } = await db
    .from('songs')
    .insert({ id, title: input.title, note: input.note, audio_path: path, position: await nextPosition(db) })
    .select(SONG_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  const signed = await db.storage.from(SONGS_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    await db.from('songs').delete().eq('id', id);
    throw new Error(`[canciones] no se pudo firmar la subida: ${signed.error?.message ?? 'sin datos'}`);
  }
  return { song: data as Song, upload: { url: signed.data.signedUrl, path } };
}

export type ReadyResult = 'ready' | 'not_found' | 'not_uploaded';

/**
 * Limpia el MP3 de una subida que terminó después de borrar la canción: la firma vale 2 horas y no
 * depende de la fila. Solo se llama sin fila; como la fila se crea antes de firmar, es huérfano.
 */
async function dropOrphan(db: SupabaseClient, path: string): Promise<'not_found'> {
  const removed = await db.storage.from(SONGS_BUCKET).remove([path]);
  if (removed.error) console.warn('[canciones] quedó un MP3 sin canción en Storage');
  return 'not_found';
}

/** Pasa la canción a lista si el MP3 ya está en Storage. */
export async function markSongReady(db: SupabaseClient, id: string, durationSec: number): Promise<ReadyResult> {
  const { data, error } = await db.from('songs').select('audio_path').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { audio_path: string } | null;
  if (!row) return dropOrphan(db, songAudioPath(id));
  const info = await db.storage.from(SONGS_BUCKET).info(row.audio_path);
  if (info.error || !info.data) return 'not_uploaded';
  // El bucket ya solo acepta MP3; se mira igual, por si alguien cambió el bucket a mano.
  const type = (info.data as { contentType?: string }).contentType;
  if (type && type !== 'audio/mpeg') return 'not_uploaded';
  const upd = await db.from('songs').update({ status: 'ready', duration_sec: durationSec }).eq('id', id).select('id');
  if (upd.error) throw new Error(upd.error.message);
  // Cero filas: la borraron mientras se confirmaba.
  if ((upd.data ?? []).length === 0) return dropOrphan(db, row.audio_path);
  return 'ready';
}

/** Las listas, en orden, con la dirección firmada. Si Storage no firma, salen sin audio. */
export async function listReadySongs(db: SupabaseClient): Promise<SongView[]> {
  const { data, error } = await db
    .from('songs')
    .select('id, title, note, duration_sec, audio_path')
    .eq('status', 'ready')
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(SONGS_LIMIT);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as (Omit<SongView, 'audio_url'> & { audio_path: string })[];
  if (rows.length === 0) return [];
  const urls = new Map<string, string>();
  const signed = await db.storage.from(SONGS_BUCKET).createSignedUrls(rows.map((r) => r.audio_path), SIGNED_URL_SECONDS);
  for (const item of signed.data ?? []) if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  return rows.map(({ audio_path, ...rest }) => ({ ...rest, audio_url: urls.get(audio_path) ?? null }));
}

/**
 * Borra el MP3 y después la fila. Devuelve false si no existe. Si Storage falla, tira y la fila
 * queda: es la única referencia al archivo, y sin ella no habría forma de reintentar.
 */
export async function deleteSong(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db.from('songs').select('audio_path').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { audio_path: string } | null;
  if (!row) return false;
  const removed = await db.storage.from(SONGS_BUCKET).remove([row.audio_path]);
  if (removed.error) throw new Error(`[canciones] no se pudo borrar el MP3: ${removed.error.message}`);
  const del = await db.from('songs').delete().eq('id', id);
  if (del.error) throw new Error(del.error.message);
  return true;
}

/** Guarda el orden: la posición de cada id es su lugar en la lista. */
export async function reorderSongs(db: SupabaseClient, ids: readonly string[]): Promise<void> {
  for (const [position, id] of ids.entries()) {
    const { error } = await db.from('songs').update({ position }).eq('id', id);
    if (error) throw new Error(error.message);
  }
}
