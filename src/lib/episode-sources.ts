import type { SupabaseClient } from '@supabase/supabase-js';
import type { EpisodeSources, Note, OnThisDayEvent, Recommendation, Topic, TopicFact, WeatherDay, WikiArticle } from './types';
import { genericTopicFor } from './wikipedia';

// Las fuentes del episodio (SPEC §3). Ninguna corta el episodio: si una falla, deja su log y el
// bloque se saltea. Las notas del bloque 2 quedan atadas a author = 'ella' y recipient = 'board'
// (CLAUDE.md, regla 3): lo que ella manda al buzón «Para Fede» nunca entra en la radio.
export const EPISODE_NOTES_LIMIT = 8;

type NoteRef = Pick<Note, 'id' | 'content'>;

async function boardNotes(db: SupabaseClient): Promise<NoteRef[]> {
  const { data, error } = await db
    .from('notes')
    .select('id, content')
    .eq('author', 'ella')
    .eq('recipient', 'board')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(EPISODE_NOTES_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as NoteRef[];
}

async function surprise(db: SupabaseClient): Promise<NoteRef | null> {
  const { data, error } = await db
    .from('notes')
    .select('id, content')
    .eq('author', 'fede')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as NoteRef[])[0] ?? null;
}

async function nextTopic(db: SupabaseClient): Promise<Pick<Topic, 'id' | 'topic'> | null> {
  const { data, error } = await db
    .from('topics')
    .select('id, topic')
    .order('last_used_at', { ascending: true, nullsFirst: true })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Pick<Topic, 'id' | 'topic'>[])[0] ?? null;
}

type RecommendationRef = Pick<Recommendation, 'id' | 'kind' | 'title' | 'note'>;

async function nextRecommendation(db: SupabaseClient): Promise<RecommendationRef | null> {
  const { data, error } = await db
    .from('recommendations')
    .select('id, kind, title, note')
    .order('used_at', { ascending: true, nullsFirst: true })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as RecommendationRef[])[0] ?? null;
}

async function context(db: SupabaseClient): Promise<string> {
  const { data, error } = await db.from('settings').select('context_md').limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { context_md: string } | null)?.context_md ?? '';
}

export interface SourceDeps {
  db: SupabaseClient;
  weather: (date: string) => Promise<WeatherDay | null>;
  /** Busca el artículo de Wikipedia del tema (fetchArticle). */
  article: (topic: string) => Promise<WikiArticle | null>;
  /** Los hechos de un día como hoy para la fecha (fetchOnThisDay). */
  onThisDay: (date: string) => Promise<OnThisDayEvent[]>;
  log: (line: string) => void;
}

/** Corre una fuente; si tira, deja el log y devuelve el vacío. */
async function soft<T>(name: string, empty: T, run: () => Promise<T>, log: (line: string) => void): Promise<T> {
  try {
    return await run();
  } catch (err) {
    log(`  ${name}: falló (${err instanceof Error ? err.message : 'error'}); el bloque se saltea`);
    return empty;
  }
}

export async function fetchSources(deps: SourceDeps, date: string): Promise<EpisodeSources> {
  const { db, log } = deps;
  const [weather, notes, surpriseNote, topic, recommendation, ctx, onThisDay] = await Promise.all([
    soft('clima', null, () => deps.weather(date), log),
    soft('notas', [], () => boardNotes(db), log),
    soft('sorpresa', null, () => surprise(db), log),
    soft('tema', null, () => nextTopic(db), log),
    soft('recomendación', null, () => nextRecommendation(db), log),
    soft('contexto', '', () => context(db), log),
    soft('efemérides', [] as OnThisDayEvent[], () => deps.onThisDay(date), log),
  ]);
  // El dato curioso: el tema de la lista o, si no hay, uno genérico. Va después de leer topics.
  const name = topic?.topic ?? genericTopicFor(date);
  const article = await soft('dato curioso', null, () => deps.article(name), log);
  const fact: TopicFact | null = article ? { topic: name, generic: topic === null, article } : null;

  const has = (ok: boolean, detail: string) => (ok ? detail : 'sin datos, se saltea');
  log(`  clima: ${has(weather !== null, 'listo')}`);
  log(`  notas: ${has(notes.length > 0, `${notes.length}`)}`);
  log(`  sorpresa: ${has(surpriseNote !== null, 'una')}`);
  // Sin el tema ni el artículo en el log: son gustos de ella y el log de Actions es público.
  log(`  dato curioso: ${has(fact !== null, fact?.generic ? 'tema genérico' : 'tema de la lista')}`);
  log(`  efemérides: ${has(onThisDay.length > 0, `${onThisDay.length}`)}`);
  log(`  recomendación: ${has(recommendation !== null, 'lista')}`);
  return { date, weather, notes, surprise: surpriseNote, topic, fact, onThisDay, recommendation, context: ctx.trim() };
}
