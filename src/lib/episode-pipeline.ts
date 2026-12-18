import { randomUUID } from 'node:crypto';
import { ResponseError, type Gateway } from '@fedemedinilla/claude-gateway';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isEpisodeDate, nextEpisodeDate } from './episode-date';
import { buildEpisodePrompt, PROMPT_VERSION, retryMessage } from './episode-prompt';
import { fetchSources } from './episode-sources';
import { dialogueWords, EPISODE_WORDS, lengthVerdict, scriptPayloadSchema } from './script';
import type { EpisodeSources, ScriptPayload, WeatherDay } from './types';

// El pipeline del episodio (SPEC §3 y D2). Corre la noche anterior en GitHub Actions.
// - Nada personal va al log: el repo es público y los logs de Actions también. Solo cantidades.
// - Antes de gastar, mira si ya hay episodio para la fecha. El tope lo pone el gateway.
// - Voz y mezcla (pasos 3 y 4) todavía no existen: el episodio sale con audio_url en null.
export const EPISODE_TASK = 'episode-script';
export const EPISODE_MAX_TOKENS = 8000;

export interface EpisodeDeps {
  db: SupabaseClient;
  gateway: Gateway;
  weather: (date: string) => Promise<WeatherDay | null>;
  now: () => Date;
  log: (line: string) => void;
}

export interface EpisodeOptions {
  /** YYYY-MM-DD. Sin fecha, el próximo lunes, miércoles o viernes. */
  date?: string;
  /** Reemplaza el episodio de esa fecha si ya existe. */
  force?: boolean;
}

export type EpisodeResult =
  | { status: 'skipped'; reason: 'exists'; date: string }
  | { status: 'published'; date: string; episodeId: string; attempts: number; words: number };

async function episodeExists(db: SupabaseClient, date: string): Promise<boolean> {
  const { data, error } = await db.from('episodes').select('id').eq('publish_date', date).maybeSingle();
  if (error) throw new Error(`[episodio] no se pudo leer episodes: ${error.message}`);
  return data !== null;
}

interface Script {
  payload: ScriptPayload;
  attempts: number;
  words: number;
}

/** Hasta dos vueltas: la segunda lleva lo que falló. Un guion inválido dos veces corta. */
async function writeScript(deps: EpisodeDeps, sources: EpisodeSources): Promise<Script> {
  const prompt = buildEpisodePrompt(sources);
  const jobId = randomUUID();
  let user = prompt.user;
  for (let attempt = 1; ; attempt++) {
    const last = attempt === 2;
    let payload: ScriptPayload;
    try {
      const res = await deps.gateway.structured(scriptPayloadSchema, {
        task: EPISODE_TASK,
        userId: null,
        jobId,
        promptVersion: PROMPT_VERSION,
        maxTokens: EPISODE_MAX_TOKENS,
        system: prompt.system,
        messages: [{ role: 'user', content: user }],
      });
      payload = res.data;
      deps.log(`  vuelta ${attempt}: costo ${res.meta.costUsd === null ? 'sin precio' : `US$ ${res.meta.costUsd.toFixed(4)}`}`);
    } catch (err) {
      if (!(err instanceof ResponseError) || err.code !== 'invalid_output') throw err;
      const problems = err.problems.map((p) => `${p.path || '(raíz)'}: ${p.code}`);
      deps.log(`  vuelta ${attempt}: guion inválido (${problems.join('; ')})`);
      if (last) throw new Error('[episodio] el guion salió inválido dos veces; no se guarda nada', { cause: err });
      user = retryMessage(prompt.user, problems.map((p) => `- ${p}`).join('\n'));
      continue;
    }

    const words = dialogueWords(payload);
    const verdict = lengthVerdict(words);
    if (verdict === 'ok') return { payload, attempts: attempt, words };
    if (last) {
      deps.log(`  aviso: el guion quedó en ${words} palabras (van de ${EPISODE_WORDS.min} a ${EPISODE_WORDS.max}); sale igual`);
      return { payload, attempts: attempt, words };
    }
    deps.log(`  vuelta ${attempt}: ${words} palabras, fuera del largo; se pide otra`);
    const want = verdict === 'short' ? 'más largo' : 'más corto';
    user = retryMessage(
      prompt.user,
      `- El diálogo tuvo ${words} palabras y tiene que ir de ${EPISODE_WORDS.min} a ${EPISODE_WORDS.max}. Hacelo ${want}.`,
    );
  }
}

async function publish(deps: EpisodeDeps, sources: EpisodeSources, script: ScriptPayload): Promise<string> {
  const { db } = deps;
  const { data, error } = await db
    .from('episodes')
    .upsert(
      {
        publish_date: sources.date,
        title: script.title,
        daily_phrase: script.daily_phrase,
        summary_md: script.summary_md,
        script_json: script,
        audio_url: null,
        duration_sec: null,
      },
      { onConflict: 'publish_date' },
    )
    .select('id')
    .single();
  if (error || !data) throw new Error(`[episodio] no se pudo guardar el episodio: ${error?.message ?? 'sin fila'}`);
  const episodeId = (data as { id: string }).id;

  // Recién con el episodio guardado se marcan las notas: si algo falló antes, siguen pendientes.
  const noteIds = [...sources.notes.map((n) => n.id), ...(sources.surprise ? [sources.surprise.id] : [])];
  const now = deps.now().toISOString();
  const steps: [string, PromiseLike<{ error: { message: string } | null }> | null][] = [
    [
      'notas',
      noteIds.length > 0 ? db.from('notes').update({ status: 'included', episode_id: episodeId }).in('id', noteIds) : null,
    ],
    ['tema', sources.topic ? db.from('topics').update({ last_used_at: now }).eq('id', sources.topic.id) : null],
    [
      'recomendación',
      sources.recommendation
        ? db.from('recommendations').update({ used_at: now }).eq('id', sources.recommendation.id)
        : null,
    ],
  ];
  for (const [name, step] of steps) {
    if (!step) continue;
    const { error: stepError } = await step;
    if (stepError) throw new Error(`[episodio] el episodio quedó guardado, pero no se pudo marcar ${name}: ${stepError.message}`);
  }
  deps.log(`  episodio guardado; ${noteIds.length} notas marcadas como incluidas`);
  return episodeId;
}

export async function runEpisode(deps: EpisodeDeps, opts: EpisodeOptions): Promise<EpisodeResult> {
  const date = opts.date ?? nextEpisodeDate(deps.now());
  if (!isEpisodeDate(date)) throw new Error(`[episodio] fecha inválida: ${date}`);
  deps.log(`Episodio del ${date}${opts.force ? ' (force)' : ''}`);

  if (!opts.force && (await episodeExists(deps.db, date))) {
    deps.log('Ya hay episodio para esa fecha; no se genera otro. Usá force para reemplazarlo.');
    return { status: 'skipped', reason: 'exists', date };
  }

  deps.log('[1/5] Fetching sources...');
  const sources = await fetchSources(deps, date);

  deps.log('[2/5] Writing script...');
  const script = await writeScript(deps, sources);
  deps.log(`  guion listo: ${script.words} palabras, ${script.payload.dialogue.length} líneas`);

  deps.log('[3/5] Voice...');
  deps.log('  todavía no hay voz; el episodio sale sin audio');
  deps.log('[4/5] Mixing...');
  deps.log('  sin audio no hay mezcla');

  deps.log('[5/5] Publishing...');
  const episodeId = await publish(deps, sources, script.payload);
  return { status: 'published', date, episodeId, attempts: script.attempts, words: script.words };
}
