import type { SupabaseClient } from '@supabase/supabase-js';
import { signedAudioUrls } from './episode-storage';
import type { EpisodeView } from './types';

// Lo que muestra la pestaña Radio (SPEC §5.1). Un episodio aparece recién el día que sale, aunque
// se genere la noche anterior (Federico, 19/12/2026): la radio es de la mañana.
// script_json no sale nunca: la app no lo necesita y tiene el guion entero.
export const EPISODES_LIMIT = 10;

interface EpisodeRow extends Omit<EpisodeView, 'audio_url'> {
  audio_path: string | null;
}

export async function listPublishedEpisodes(db: SupabaseClient, today: string): Promise<EpisodeView[]> {
  const { data, error } = await db
    .from('episodes')
    .select('id, publish_date, title, daily_phrase, summary_md, duration_sec, audio_path')
    .lte('publish_date', today)
    .order('publish_date', { ascending: false })
    .limit(EPISODES_LIMIT);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as EpisodeRow[];
  const urls = await signedAudioUrls(
    db,
    rows.flatMap((r) => (r.audio_path ? [r.audio_path] : [])),
  );
  return rows.map(({ audio_path, ...rest }) => ({ ...rest, audio_url: audio_path ? (urls.get(audio_path) ?? null) : null }));
}
