import { episodeTrack, songTrack, type Track, type TrackKind } from './player';
import type { EpisodeView, SongView } from './types';

// Los pedidos de Radio desde el navegador. Cada respuesta trae direcciones firmadas nuevas, por eso
// viaja con la hora en que se pidió.

export class NoAccessError extends Error {}

/** Sin respuesta en este tiempo, cuenta como sin conexión. */
const TIMEOUT_MS = 15_000;

async function getList<T>(path: string): Promise<{ body: T; fetchedAt: number }> {
  const fetchedAt = Date.now();
  const res = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 401) throw new NoAccessError('Sin acceso');
  if (!res.ok) throw new Error(`${path} respondió ${res.status}`);
  return { body: (await res.json()) as T, fetchedAt };
}

export interface EpisodeItem {
  view: EpisodeView;
  /** null si salió solo escrito. */
  track: Track | null;
}

export interface SongItem {
  view: SongView;
  track: Track;
}

export async function fetchEpisodes(): Promise<EpisodeItem[]> {
  const { body, fetchedAt } = await getList<{ episodes: EpisodeView[] }>('/api/episodes');
  return body.episodes.map((view) => ({ view, track: episodeTrack(view, fetchedAt) }));
}

/** Solo las que se pueden escuchar. */
export async function fetchSongs(): Promise<SongItem[]> {
  const { body, fetchedAt } = await getList<{ songs: SongView[] }>('/api/songs');
  return body.songs.flatMap((view) => {
    const track = songTrack(view, fetchedAt);
    return track ? [{ view, track }] : [];
  });
}

/** Para el reproductor: la misma lista, con direcciones nuevas. */
export async function fetchTracks(kind: TrackKind): Promise<Track[]> {
  if (kind === 'song') return (await fetchSongs()).map((s) => s.track);
  return (await fetchEpisodes()).flatMap((e) => (e.track ? [e.track] : []));
}
