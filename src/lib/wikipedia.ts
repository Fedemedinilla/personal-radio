import { z } from 'zod';
import type { WikiArticle } from './types';

// Bloque 3 del episodio (SPEC §3, radio-5): el dato curioso sale del artículo de Wikipedia en
// español sobre el tema, no de la memoria de Claude. Sin clave. Todo lo que no es la llamada es
// puro y se prueba con respuestas guardadas. Si algo falla, fetchArticle devuelve null y el
// bloque se saltea (CLAUDE.md, regla 4).
//
// Wikimedia pide un User-Agent con contacto y pocos pedidos. Un episodio hace como mucho
// 1 búsqueda y ARTICLE_TRIES pedidos de texto, uno detrás del otro.
// https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy

export const WIKIPEDIA_API = 'https://es.wikipedia.org/w/api.php';
export const WIKIPEDIA_USER_AGENT = 'personal-radio/1.0 (https://github.com/Fedemedinilla/personal-radio)';
export const ARTICLE_MAX_CHARS = 4000;
const ARTICLE_MIN_CHARS = 300;
const ARTICLE_TRIES = 3;
const TIMEOUT_MS = 10_000;

/** Secciones del final que no suman al dato: desde la primera, se corta. */
const TAIL_SECTIONS = /^==+\s*(Referencias|Notas|Bibliografía|Véase también|Enlaces externos|Fuentes)\s*==+\s*$/m;

/**
 * Temas para cuando no hay ninguno cargado en /fede. Son generales: no dicen nada de ella, y el
 * prompt pide no presentarlos como un gusto suyo.
 */
export const GENERIC_TOPICS = [
  'Pulpo',
  'Aurora polar',
  'Ginkgo biloba',
  'Colibrí',
  'Río de la Plata',
  'Luna',
  'Ballena jorobada',
  'Helecho',
  'Cometa Halley',
  'Hornero',
  'Bioluminiscencia',
  'Jacarandá',
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Rota por día: cada episodio toca uno distinto y la misma fecha siempre da el mismo. */
export function genericTopicFor(date: string): string {
  if (!DATE_RE.test(date)) throw new Error(`Fecha inválida: ${date}`);
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return GENERIC_TOPICS[day % GENERIC_TOPICS.length];
}

function apiUrl(params: Record<string, string>): string {
  return `${WIKIPEDIA_API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }).toString()}`;
}

export function searchUrl(topic: string): string {
  return apiUrl({ list: 'search', srsearch: topic, srlimit: String(ARTICLE_TRIES), srnamespace: '0' });
}

export function extractUrl(title: string): string {
  return apiUrl({ prop: 'extracts|pageprops', ppprop: 'disambiguation', explaintext: '1', redirects: '1', titles: title });
}

export function articleUrl(title: string): string {
  return `https://es.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

const searchSchema = z.object({
  query: z.object({ search: z.array(z.object({ title: z.string() })) }),
});

export function parseSearch(json: unknown): string[] {
  const parsed = searchSchema.safeParse(json);
  return parsed.success ? parsed.data.query.search.map((r) => r.title) : [];
}

/** Corta antes de las referencias y, si sigue largo, en el último párrafo que entra. */
export function trimArticle(text: string, max: number = ARTICLE_MAX_CHARS): string {
  const tail = TAIL_SECTIONS.exec(text);
  const body = (tail ? text.slice(0, tail.index) : text).trim();
  if (body.length <= max) return body;
  const head = body.slice(0, max);
  const lastBreak = head.lastIndexOf('\n\n');
  return (lastBreak > 0 ? head.slice(0, lastBreak) : head).trim();
}

const extractSchema = z.object({
  query: z.object({
    pages: z.array(
      z.object({
        title: z.string(),
        missing: z.boolean().optional(),
        extract: z.string().optional(),
        pageprops: z.record(z.string(), z.unknown()).optional(),
      }),
    ),
  }),
});

/** El artículo, o null si falta, es una desambiguación o es muy corto para sacar un dato. */
export function parseExtract(json: unknown): WikiArticle | null {
  const parsed = extractSchema.safeParse(json);
  if (!parsed.success) return null;
  const page = parsed.data.query.pages[0];
  if (!page || page.missing || page.extract === undefined) return null;
  if (page.pageprops && 'disambiguation' in page.pageprops) return null;
  const text = trimArticle(page.extract);
  if (text.length < ARTICLE_MIN_CHARS) return null;
  return { title: page.title, url: articleUrl(page.title), text };
}

export type WikipediaFetch = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class WikipediaError extends Error {}

/** GET con el User-Agent y el tiempo límite. Tira WikipediaError si la respuesta no es 2xx. */
export async function wikipediaGet(url: string, fetchImpl: WikipediaFetch, timeoutMs: number = TIMEOUT_MS): Promise<unknown> {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': WIKIPEDIA_USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new WikipediaError(`Wikipedia respondió ${res.status}`);
  return res.json();
}

/**
 * Busca el tema y trae el primer artículo útil. Nunca tira. El log no nombra el tema: los logs de
 * Actions de un repo público se ven, y los temas son gustos de ella.
 */
export async function fetchArticle(
  topic: string,
  fetchImpl: WikipediaFetch = fetch,
  log: (msg: string) => void = console.warn,
): Promise<WikiArticle | null> {
  try {
    const titles = parseSearch(await wikipediaGet(searchUrl(topic), fetchImpl)).slice(0, ARTICLE_TRIES);
    for (const title of titles) {
      const article = parseExtract(await wikipediaGet(extractUrl(title), fetchImpl));
      if (article) return article;
    }
    log('[wikipedia] No hay un artículo útil para el tema; el episodio sale sin el dato curioso');
    return null;
  } catch (err) {
    const reason = err instanceof WikipediaError ? err.message : err instanceof Error ? err.name : 'error';
    log(`[wikipedia] No se pudo consultar (${reason}); el episodio sale sin el dato curioso`);
    return null;
  }
}
