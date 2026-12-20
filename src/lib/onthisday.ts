import { z } from 'zod';
import type { OnThisDayEvent } from './types';
import { WikipediaError, wikipediaGet, type WikipediaFetch } from './wikipedia';

// Bloque 5 del episodio (SPEC §3, radio-6): «qué pasó un día como hoy» sale del feed de Wikipedia
// en español, no de la memoria de Claude, que puede errar fechas. Un pedido por episodio, sin
// clave. El feed trae muchos hechos pesados, así que un filtro deja solo los livianos.

export const ONTHISDAY_MAX = 5;
const CONTEXT_MAX_CHARS = 300;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function onThisDayUrl(date: string): string {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Fecha inválida: ${date}`);
  return `https://es.wikipedia.org/api/rest_v1/feed/onthisday/events/${m[2]}/${m[3]}`;
}

// Raíces que dejan un hecho afuera: muertes, violencia, accidentes, guerras, desastres, cárcel,
// enfermedades y política. Se comparan sin tildes y al principio de palabra, para que «mata» no
// agarre «Matemática» ni «rey» agarre «reyerta»: por eso las raíces cortas van con \b al final.
const HEAVY_ROOTS = [
  'muer', 'murio', 'fallec', 'asesin', 'mata\\b', 'matan\\b', 'mato\\b', 'masacre', 'genocid', 'holocaust',
  'victima', 'herid', 'cadaver', 'suicid',
  'guerra', 'batalla', 'bombarde', 'bomba', 'atentad', 'ataque', 'atac', 'tiroteo', 'disparo', 'fusil',
  'armad', 'arma\\b', 'armas\\b', 'ejercito', 'soldad', 'militar', 'tropas', 'invad', 'invasion', 'ocupacion',
  'golpe de estado', 'dictadura', 'revolucion', 'rebel', 'insurrec', 'disturbio', 'sofoca', 'represi',
  'terror', 'secuestr', 'tortur', 'malos tratos', 'ejecut', 'preso', 'carcel', 'prision', 'condena',
  'accidente', 'se estrell', 'naufrag', 'descarril', 'choque', 'colision', 'catastrofe', 'tragedia',
  'terremoto', 'sismo', 'tsunami', 'huracan', 'tornado', 'inundacion', 'erupcion', 'incendio', 'explosi',
  'nuclear', 'atomic', 'pirata', 'conquist', 'expuls', 'esclav', 'proxenet', 'violen', 'abus',
  'epidemia', 'pandemia', 'enfermedad', 'virus',
  'presidente', 'primer ministro', 'gobierno', 'gabinete', 'partido', 'eleccion', 'parlamento', 'senado',
  'congreso nacional', 'rey\\b', 'reina\\b', 'trono', 'emperador', 'kaiser', 'virrey', 'abdica', 'soberania', 'exigencias',
];
const HEAVY = new RegExp(`\\b(?:${HEAVY_ROOTS.join('|')})`, 'i');

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** true si el hecho no va en una radio para arrancar el día liviano. */
export function isHeavy(text: string): boolean {
  return HEAVY.test(fold(text));
}

const feedSchema = z.object({
  events: z.array(
    z.object({
      text: z.string(),
      year: z.number(),
      pages: z.array(z.object({ description: z.string().optional(), extract: z.string().optional() })).optional(),
    }),
  ),
});

function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf('. ');
  return end > 0 ? cut.slice(0, end + 1) : cut.trim();
}

/** Un hecho del feed con el texto entero de sus páginas, que solo sirve para el filtro. */
export interface ParsedOnThisDay extends OnThisDayEvent {
  /** Descripciones y resúmenes completos de todas sus páginas. No va al guion. */
  related: string;
}

export function parseOnThisDay(json: unknown): ParsedOnThisDay[] {
  const parsed = feedSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.events.map((e) => {
    const pages = e.pages ?? [];
    const extract = pages[0]?.extract?.trim();
    const related = pages.flatMap((p) => [p.description ?? '', p.extract ?? '']).join(' ');
    return { year: e.year, text: e.text.trim(), context: extract ? shorten(extract, CONTEXT_MAX_CHARS) : null, related };
  });
}

/**
 * Los livianos, hasta ONTHISDAY_MAX, repartidos a lo largo de la lista (el feed viene del más nuevo
 * al más viejo), así no salen cinco del mismo siglo. Para la misma lista, siempre los mismos.
 * El filtro mira también las páginas enteras: a veces el texto es neutro y lo pesado está en la
 * descripción o más abajo del resumen (el 21/12, «Vuelo 103 de Pan Am»).
 */
export function pickEvents(events: readonly (OnThisDayEvent & { related?: string })[]): OnThisDayEvent[] {
  const light = events
    .filter((e) => !isHeavy(`${e.text} ${e.context ?? ''} ${e.related ?? ''}`))
    .map(({ year, text, context }) => ({ year, text, context }));
  if (light.length <= ONTHISDAY_MAX) return light;
  const step = (light.length - 1) / (ONTHISDAY_MAX - 1);
  return Array.from({ length: ONTHISDAY_MAX }, (_, i) => light[Math.round(i * step)]);
}

/** Trae los hechos del día del episodio. Nunca tira: con cualquier falla devuelve []. */
export async function fetchOnThisDay(
  date: string,
  fetchImpl: WikipediaFetch = fetch,
  log: (msg: string) => void = console.warn,
): Promise<OnThisDayEvent[]> {
  try {
    return pickEvents(parseOnThisDay(await wikipediaGet(onThisDayUrl(date), fetchImpl)));
  } catch (err) {
    const reason = err instanceof WikipediaError ? err.message : err instanceof Error ? err.name : 'error';
    log(`[efemérides] No se pudo consultar Wikipedia (${reason}); el episodio sale sin el bloque`);
    return [];
  }
}
