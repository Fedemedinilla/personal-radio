import type { SupabaseClient } from '@supabase/supabase-js';
import { genericDocumentaryTheme } from './documentary';
import { isPremiereDay } from './premieres';
import type { DocumentaryPick, EpisodeSources, Note, OnThisDayEvent, Recommendation, Topic, TopicFact, WeatherDay, WikiArticle } from './types';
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

type TopicRef = Pick<Topic, 'id' | 'topic'>;

/** Los dos que hace más que no salen: el primero es del dato curioso y el segundo, del documental. */
async function nextTopics(db: SupabaseClient): Promise<TopicRef[]> {
  const { data, error } = await db
    .from('topics')
    .select('id, topic')
    .order('last_used_at', { ascending: true, nullsFirst: true })
    .limit(2);
  if (error) throw new Error(error.message);
  return (data ?? []) as TopicRef[];
}

type RecommendationRef = Pick<Recommendation, 'id' | 'kind' | 'title' | 'note' | 'used_at'>;

async function nextRecommendation(db: SupabaseClient): Promise<RecommendationRef | null> {
  const { data, error } = await db
    .from('recommendations')
    .select('id, kind, title, note, used_at')
    .order('used_at', { ascending: true, nullsFirst: true })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as RecommendationRef[])[0] ?? null;
}

/** Las películas de la lista, usadas o no: un documental que ya está ahí no se repite. */
async function filmTitles(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from('recommendations').select('title').eq('kind', 'film').limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Pick<Recommendation, 'title'>[]).map((r) => r.title);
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
  /** Busca un documental del tema que no esté entre los títulos (findDocumentary). */
  findDocumentary: (theme: string, used: readonly string[]) => Promise<WikiArticle | null>;
  /** Elige un estreno que no esté entre los títulos (findPremiere). */
  findPremiere: (date: string, used: readonly string[]) => Promise<WikiArticle | null>;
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
  const [weather, notes, surpriseNote, topics, nextRec, ctx, onThisDay] = await Promise.all([
    soft('clima', null, () => deps.weather(date), log),
    soft('notas', [], () => boardNotes(db), log),
    soft('sorpresa', null, () => surprise(db), log),
    soft('tema', [] as TopicRef[], () => nextTopics(db), log),
    soft('recomendación', null, () => nextRecommendation(db), log),
    soft('contexto', '', () => context(db), log),
    soft('efemérides', [] as OnThisDayEvent[], () => deps.onThisDay(date), log),
  ]);
  const topic = topics[0] ?? null;
  // El dato curioso: el tema de la lista o, si no hay, uno genérico. Va después de leer topics.
  const name = topic?.topic ?? genericTopicFor(date);
  const article = await soft('dato curioso', null, () => deps.article(name), log);
  const fact: TopicFact | null = article ? { topic: name, generic: topic === null, article } : null;

  // Una recomendación de Federico sin usar va primero. Si no queda, se busca un documental, y si no
  // aparece ninguno, vuelve la que hace más que no sale.
  let documentary: DocumentaryPick | null = null;
  if (!nextRec || nextRec.used_at !== null) {
    const docTopic = topics[1] ?? topic;
    const found = await soft(
      'documental',
      null,
      async () => deps.findDocumentary(docTopic?.topic ?? genericDocumentaryTheme(date), await filmTitles(db)),
      log,
    );
    if (found) documentary = { topic: docTopic, article: found };
  }
  const recommendation =
    documentary || !nextRec ? null : { id: nextRec.id, kind: nextRec.kind, title: nextRec.title, note: nextRec.note };

  const premiere = isPremiereDay(date)
    ? await soft(
        'estreno',
        null,
        async () => {
          const chosen = documentary ? [documentary.article.title] : recommendation ? [recommendation.title] : [];
          return deps.findPremiere(date, [...(await filmTitles(db)), ...chosen]);
        },
        log,
      )
    : null;

  const has = (ok: boolean, detail: string) => (ok ? detail : 'sin datos, se saltea');
  log(`  clima: ${has(weather !== null, 'listo')}`);
  log(`  notas: ${has(notes.length > 0, `${notes.length}`)}`);
  log(`  sorpresa: ${has(surpriseNote !== null, 'una')}`);
  // Sin el tema ni el artículo en el log: son gustos de ella y el log de Actions es público.
  log(`  dato curioso: ${has(fact !== null, fact?.generic ? 'tema genérico' : 'tema de la lista')}`);
  log(`  efemérides: ${has(onThisDay.length > 0, `${onThisDay.length}`)}`);
  log(`  recomendación: ${has(documentary !== null || recommendation !== null, documentary ? 'documental' : 'de la lista')}`);
  if (isPremiereDay(date)) log(`  estreno: ${has(premiere !== null, 'listo')}`);
  return { date, weather, notes, surprise: surpriseNote, topic, fact, onThisDay, recommendation, documentary, premiere, context: ctx.trim() };
}
