import type { SupabaseClient } from '@supabase/supabase-js';

// El audio vive en el bucket privado episodes-audio (migración 20261219000000). En episodes.audio_path
// se guarda la ruta dentro del bucket, no una dirección: la app la firma cada vez que la muestra.
export const AUDIO_BUCKET = 'episodes-audio';
/** Lo que dura una dirección firmada. Alcanza para escuchar el episodio con pausas. */
export const SIGNED_URL_SECONDS = 6 * 60 * 60;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function episodeAudioPath(date: string): string {
  if (!DATE_RE.test(date)) throw new Error(`Fecha inválida: ${date}`);
  return `episodes/${date}.mp3`;
}

export async function uploadEpisodeAudio(db: SupabaseClient, date: string, mp3: Buffer): Promise<string> {
  const path = episodeAudioPath(date);
  const { error } = await db.storage.from(AUDIO_BUCKET).upload(path, mp3, { contentType: 'audio/mpeg', upsert: true, cacheControl: '3600' });
  if (error) throw new Error(`[audio] no se pudo subir ${path}: ${error.message}`);
  return path;
}

export type Asset = 'intro' | 'outro';

// Storage responde 400 con statusCode '404' cuando el objeto no existe. [SIN VERIFICAR] contra
// un Supabase real: por las dudas también se mira el status y el mensaje.
function isNotFound(error: { message: string; status?: unknown; statusCode?: unknown }): boolean {
  return error.statusCode === '404' || error.status === 404 || /not found/i.test(error.message);
}

/** La intro o la outro que Federico sube a assets/. Si no está, null: el episodio sale sin ella. */
export async function downloadAsset(db: SupabaseClient, asset: Asset): Promise<Buffer | null> {
  const { data, error } = await db.storage.from(AUDIO_BUCKET).download(`assets/${asset}.mp3`);
  if (error) {
    if (isNotFound(error as { message: string; status?: unknown; statusCode?: unknown })) return null;
    throw new Error(`[audio] no se pudo bajar la ${asset}: ${error.message}`);
  }
  return Buffer.from(await data.arrayBuffer());
}

/** Dirección firmada para el <audio>. Si falla, null: la pestaña Radio muestra el guion sin reproductor. */
export async function signedAudioUrl(db: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await db.storage.from(AUDIO_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Firma varias rutas en un solo pedido. Si Storage falla, devuelve un mapa vacío: los episodios salen sin audio. */
export async function signedAudioUrls(db: SupabaseClient, paths: readonly string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await db.storage.from(AUDIO_BUCKET).createSignedUrls([...paths], SIGNED_URL_SECONDS);
  if (error || !data) return urls;
  for (const item of data) if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  return urls;
}
