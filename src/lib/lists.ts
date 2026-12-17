import type { SupabaseClient } from '@supabase/supabase-js';
import type { NewRecommendationInput, NewTopicInput, Recommendation, Topic } from './types';

// Las listas de /fede: temas y recomendaciones para el guion (SPEC.md §4 y §5.1).
// Solo las usa Federico con la sesión de admin; el pipeline las lee con la service role.
const TOPIC_COLUMNS = 'id, topic, last_used_at';
const RECOMMENDATION_COLUMNS = 'id, kind, title, note, used_at';
const LIST_LIMIT = 200;

/** Lo que el pipeline va a usar primero arriba: nunca usados y después los más viejos. */
export async function listTopics(db: SupabaseClient): Promise<Topic[]> {
  const { data, error } = await db
    .from('topics')
    .select(TOPIC_COLUMNS)
    .order('last_used_at', { ascending: true, nullsFirst: true })
    .limit(LIST_LIMIT)
    .returns<Topic[]>();
  if (error) throw error;
  return data ?? [];
}

export async function createTopic(db: SupabaseClient, input: NewTopicInput): Promise<Topic> {
  const { data, error } = await db.from('topics').insert({ topic: input.topic }).select(TOPIC_COLUMNS).single<Topic>();
  if (error) throw error;
  return data;
}

export async function listRecommendations(db: SupabaseClient): Promise<Recommendation[]> {
  const { data, error } = await db
    .from('recommendations')
    .select(RECOMMENDATION_COLUMNS)
    .order('used_at', { ascending: true, nullsFirst: true })
    .limit(LIST_LIMIT)
    .returns<Recommendation[]>();
  if (error) throw error;
  return data ?? [];
}

export async function createRecommendation(
  db: SupabaseClient,
  input: NewRecommendationInput,
): Promise<Recommendation> {
  const { data, error } = await db
    .from('recommendations')
    .insert({ kind: input.kind, title: input.title, note: input.note })
    .select(RECOMMENDATION_COLUMNS)
    .single<Recommendation>();
  if (error) throw error;
  return data;
}

/** Devuelve false si no existe. */
export async function deleteListItem(
  db: SupabaseClient,
  table: 'topics' | 'recommendations',
  id: string,
): Promise<boolean> {
  const { data, error } = await db.from(table).delete().eq('id', id).select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}
