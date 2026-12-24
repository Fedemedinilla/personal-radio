import { randomUUID } from 'node:crypto';
import { GatewayError, ResponseError, type Gateway } from '@fedemedinilla/claude-gateway';
import type { SupabaseClient } from '@supabase/supabase-js';
import { findDocumentary, type DocumentarySource } from './documentary';
import { isEpisodeDate, nextEpisodeDate } from './episode-date';
import { buildEpisodePrompt, PROMPT_VERSION, retryMessage } from './episode-prompt';
import { fetchSources } from './episode-sources';
import { findPremiere, type PremiereSource } from './premieres';
import { dialogueWords, EPISODE_WORDS, lengthVerdict, scriptPayloadSchema } from './script';
import type { EpisodeSources, OnThisDayEvent, ScriptPayload, WeatherDay, WikiArticle } from './types';
import { VoiceError } from './voice';

// El pipeline del episodio (SPEC §3 y D2). Corre la noche anterior en GitHub Actions.
// - Nada personal va al log: el repo es público y los logs de Actions también. Solo cantidades.
// - Antes de gastar, mira si ya hay episodio para la fecha. El tope lo pone el gateway.
// - Voz, mezcla y subida (pasos 3 y 4) son piezas inyectadas. Si falta una o falla, el episodio
//   sale igual, sin audio (CLAUDE.md, regla 4): el guion ya está pago y la app lo muestra escrito.
// - De un error, al log solo va lo que devuelve describeError; las fuentes pasan por sourcesLog.
export const EPISODE_TASK = 'episode-script';
export const EPISODE_MAX_TOKENS = 8000;

/** Las piezas del audio. El CLI las arma con el cliente de voz, ffmpeg y el bucket. */
export interface AudioDeps {
  synthesize(dialogue: ScriptPayload['dialogue']): Promise<{ wav: Buffer; durationSec: number }>;
  mix(voiceWav: Buffer): Promise<{ audio: Buffer; durationSec: number }>;
  /** Sube el MP3 y devuelve la ruta dentro del bucket. */
  upload(date: string, audio: Buffer): Promise<string>;
}

export interface EpisodeDeps {
  db: SupabaseClient;
  audio?: AudioDeps;
  gateway: Gateway;
  weather: (date: string) => Promise<WeatherDay | null>;
  /** El artículo de Wikipedia para el dato curioso (src/lib/wikipedia.ts). */
  article: (topic: string) => Promise<WikiArticle | null>;
  /** Los hechos de un día como hoy (src/lib/onthisday.ts). */
  onThisDay: (date: string) => Promise<OnThisDayEvent[]>;
  /** De dónde salen los documentales: Wikipedia (wikipediaDocumentaries). */
  documentaries: DocumentarySource;
  /** De dónde salen los estrenos: Wikidata y Wikipedia (wikidataPremieres). */
  premieres: PremiereSource;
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
  | { status: 'published'; date: string; episodeId: string; attempts: number; words: number; audio: boolean };

/** Las causas de texto fijo que sirven para diagnosticar. Lo demás de un mensaje ajeno no se escribe. */
const KNOWN_CAUSE = new RegExp(
  [
    'fetch failed|HTTP \\d{3} error|Bad Gateway|Service Unavailable|Gateway Time-?out',
    'Invalid Compact JWS|jwt expired|signature verification failed|row-level security',
    'The object exceeded the maximum allowed size|Bucket not found',
    'ENOENT|Invalid data found when processing input|Unknown encoder|No space left on device',
  ].join('|'),
);

/**
 * Un error, para el log público: paso, código y estado, nunca el texto de un servicio externo, que
 * puede citar las notas o el guion. En los errores propios ese texto va después de «: ».
 */
export function describeError(err: unknown): string {
  if (err instanceof VoiceError) {
    return err.status === null ? err.message : `Gemini respondió ${err.status}${err.reason ? ` (${err.reason})` : ''}`;
  }
  // El gateway ya retiene el mensaje de la API: los suyos llevan códigos, montos y rutas.
  if (err instanceof GatewayError) return `${err.name}: ${err.message}`;
  if (!(err instanceof Error)) return 'error desconocido';
  // Un SyntaxError o un TypeError pueden citar datos: quedan el nombre y el lugar del código.
  if (err.name !== 'Error') {
    const place = /[\w-]+\.ts:\d+/.exec(err.stack?.split('\n').filter((l) => /^\s+at /.test(l)).join('\n') ?? '');
    return `${err.name}${place ? ` en ${place[0]}` : ''}`;
  }
  const [own = ''] = err.message.split(/: |\n/, 1);
  const rest = err.message.slice(own.length);
  // El registro de gasto pone el código de Postgres delante del texto (src/lib/ledger.ts).
  const code = own.startsWith('[ledger]') ? /^: ((?=[A-Z]*\d)[0-9A-Z]{5}|PGRST\d+) /.exec(rest)?.[1] : undefined;
  const cause = code ?? KNOWN_CAUSE.exec(rest)?.[0];
  return `${own}${cause ? ` (${cause})` : ''}`;
}

/**
 * El log de las fuentes. soft() (src/lib/episode-sources.ts) escribe el mensaje crudo del error, que
 * puede ser una página entera o citar una fila: acá queda la fuente y, si se reconoce, la causa.
 */
function sourcesLog(log: (line: string) => void): (line: string) => void {
  return (line) => {
    const failed = /^( {2}[^:(]+: falló) \(/.exec(line);
    if (!failed) return log(line);
    const cause = KNOWN_CAUSE.exec(line.slice(failed[0].length))?.[0];
    log(`${failed[1]}${cause ? ` (${cause})` : ''}; el bloque se saltea`);
  };
}

/** Lo que se cuenta de una falla de Supabase: el mensaje puede citar la fila o traer una página entera. */
function dbDetail(code: string | undefined, status: number): string {
  if (status === 0) return 'sin conexión';
  return `${code && /^[0-9A-Z]{1,10}$/.test(code) ? code : 'sin código'}, HTTP ${status}`;
}

async function episodeExists(db: SupabaseClient, date: string): Promise<boolean> {
  const { data, error, status } = await db.from('episodes').select('id').eq('publish_date', date).maybeSingle();
  if (error) throw new Error(`[episodio] no se pudo leer episodes (${dbDetail(error.code, status)})`);
  return data !== null;
}

interface Script {
  payload: ScriptPayload;
  attempts: number;
  words: number;
}

/** Hasta dos vueltas: la segunda lleva lo que falló. Un guion inválido dos veces corta. */
async function writeScript(deps: EpisodeDeps, sources: EpisodeSources, jobId: string): Promise<Script> {
  const prompt = buildEpisodePrompt(sources);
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

interface PublishedAudio {
  path: string;
  durationSec: number;
}

/** Pasos 3 y 4. Nunca tira: una falla deja el log y el episodio sale sin audio. */
async function makeAudio(deps: EpisodeDeps, date: string, script: ScriptPayload): Promise<PublishedAudio | null> {
  const { audio, log } = deps;
  log('[3/5] Voice...');
  if (!audio) {
    log('  sin las piezas de audio; el episodio sale sin audio');
    log('[4/5] Mixing...');
    return null;
  }
  let step = 'voz';
  try {
    const voice = await audio.synthesize(script.dialogue);
    log(`  voz lista: ${Math.round(voice.durationSec)} s`);
    log('[4/5] Mixing...');
    step = 'mezcla';
    const mixed = await audio.mix(voice.wav);
    log(`  mezcla lista: ${Math.round(mixed.durationSec)} s, ${Math.round(mixed.audio.length / 1024)} KB`);
    step = 'subida';
    const path = await audio.upload(date, mixed.audio);
    log('  audio subido');
    return { path, durationSec: mixed.durationSec };
  } catch (err) {
    log(`  falló la ${step}; el episodio sale sin audio (${describeError(err)})`);
    return null;
  }
}

async function publish(
  deps: EpisodeDeps,
  sources: EpisodeSources,
  script: ScriptPayload,
  audio: PublishedAudio | null,
): Promise<string> {
  const { db } = deps;
  const { data, error, status } = await db
    .from('episodes')
    .upsert(
      {
        publish_date: sources.date,
        title: script.title,
        daily_phrase: script.daily_phrase,
        summary_md: script.summary_md,
        script_json: script,
        audio_path: audio?.path ?? null,
        duration_sec: audio ? Math.round(audio.durationSec) : null,
      },
      { onConflict: 'publish_date' },
    )
    .select('id')
    .single();
  if (error || !data) throw new Error(`[episodio] no se pudo guardar el episodio (${error ? dbDetail(error.code, status) : 'sin fila'})`);
  const episodeId = (data as { id: string }).id;

  // Recién con el episodio guardado se marcan las notas: si algo falló antes, siguen pendientes.
  const noteIds = [...sources.notes.map((n) => n.id), ...(sources.surprise ? [sources.surprise.id] : [])];
  const topicIds = [...new Set([sources.topic?.id, sources.documentary?.topic?.id].filter((id) => id !== undefined))];
  const now = deps.now().toISOString();
  const steps: [string, PromiseLike<{ error: { code: string } | null; status: number }> | null][] = [
    [
      'notas',
      noteIds.length > 0 ? db.from('notes').update({ status: 'included', episode_id: episodeId }).in('id', noteIds) : null,
    ],
    ['tema', topicIds.length > 0 ? db.from('topics').update({ last_used_at: now }).in('id', topicIds) : null],
    [
      'recomendación',
      sources.recommendation
        ? db.from('recommendations').update({ used_at: now }).eq('id', sources.recommendation.id)
        : null,
    ],
    // Queda en la lista como ya usado: así no se repite y Federico ve en /fede qué salió.
    [
      'documental',
      sources.documentary
        ? db.from('recommendations').insert({ kind: 'film', title: sources.documentary.article.title, note: null, used_at: now })
        : null,
    ],
  ];
  if (sources.premiere) {
    steps.push(['estreno', db.from('recommendations').insert({ kind: 'film', title: sources.premiere.title, note: null, used_at: now })]);
  }
  for (const [name, step] of steps) {
    if (!step) continue;
    const { error: stepError, status: stepStatus } = await step;
    if (stepError) throw new Error(`[episodio] el episodio quedó guardado, pero no se pudo marcar ${name} (${dbDetail(stepError.code, stepStatus)})`);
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
  const jobId = randomUUID();
  const log = sourcesLog(deps.log);
  const review = { gateway: deps.gateway, task: EPISODE_TASK, jobId, log };
  const sources = await fetchSources(
    {
      ...deps,
      findDocumentary: (theme, used) => findDocumentary({ ...review, source: deps.documentaries }, theme, used),
      findPremiere: (day, used) => findPremiere({ ...review, source: deps.premieres }, day, used),
      log,
    },
    date,
  );

  deps.log('[2/5] Writing script...');
  const script = await writeScript(deps, sources, jobId);
  deps.log(`  guion listo: ${script.words} palabras, ${script.payload.dialogue.length} líneas`);

  const audio = await makeAudio(deps, date, script.payload);

  deps.log('[5/5] Publishing...');
  const episodeId = await publish(deps, sources, script.payload, audio);
  return { status: 'published', date, episodeId, attempts: script.attempts, words: script.words, audio: audio !== null };
}
