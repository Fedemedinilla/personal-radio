import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ARTICLE_MAX_CHARS,
  GENERIC_TOPICS,
  WIKIPEDIA_USER_AGENT,
  articleUrl,
  extractUrl,
  fetchArticle,
  genericTopicFor,
  parseExtract,
  parseSearch,
  searchUrl,
  trimArticle,
} from '@/lib/wikipedia';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/wikipedia/${name}`, import.meta.url), 'utf8'));

const SEARCH = fixture('search-pulpos.json');
const OCTOPODA = fixture('extract-octopoda.json');
const MERCURIO = fixture('extract-mercurio-desambiguacion.json');

describe('direcciones', () => {
  it('busca en Wikipedia en español, solo artículos, y pide el texto plano de una página', () => {
    const s = new URL(searchUrl('Pulpos'));
    expect(s.origin).toBe('https://es.wikipedia.org');
    expect(s.searchParams.get('list')).toBe('search');
    expect(s.searchParams.get('srsearch')).toBe('Pulpos');
    expect(s.searchParams.get('srnamespace')).toBe('0');
    const e = new URL(extractUrl('Los Pulpos'));
    expect(e.searchParams.get('titles')).toBe('Los Pulpos');
    expect(e.searchParams.get('explaintext')).toBe('1');
    expect(e.searchParams.get('redirects')).toBe('1');
    expect(articleUrl('Pulpo Paul')).toBe('https://es.wikipedia.org/wiki/Pulpo_Paul');
  });

  it('el User-Agent lleva un contacto, como pide la política de Wikimedia', () => {
    expect(WIKIPEDIA_USER_AGENT).toMatch(/^personal-radio\/\d+\.\d+ \(https:\/\/github\.com\/.+\)$/);
  });
});

describe('respuestas', () => {
  it('saca los títulos de la búsqueda, en orden', () => {
    expect(parseSearch(SEARCH)).toEqual(['Octopoda', 'Los Pulpos', 'Pulpo Paul']);
    expect(parseSearch({ query: { search: [] } })).toEqual([]);
    expect(parseSearch({ error: 'x' })).toEqual([]);
  });

  it('saca el artículo con su dirección y el texto recortado', () => {
    const a = parseExtract(OCTOPODA);
    expect(a?.title).toBe('Octopoda');
    expect(a?.url).toBe('https://es.wikipedia.org/wiki/Octopoda');
    expect(a?.text).toMatch(/^Los octópodos/);
    expect(a?.text.length).toBeLessThanOrEqual(ARTICLE_MAX_CHARS);
  });

  it('descarta las páginas de desambiguación, las que faltan y las muy cortas', () => {
    expect(parseExtract(MERCURIO)).toBeNull();
    expect(parseExtract({ query: { pages: [{ title: 'Nada', missing: true }] } })).toBeNull();
    expect(parseExtract({ query: { pages: [{ title: 'Corto', extract: 'Una línea.' }] } })).toBeNull();
    expect(parseExtract('no es json')).toBeNull();
  });

  it('el recorte corta en un párrafo y deja afuera las referencias', () => {
    const text = `${'Primer párrafo con datos. '.repeat(10)}\n\n${'Segundo párrafo. '.repeat(400)}`;
    const cut = trimArticle(text, 600);
    expect(cut).toBe('Primer párrafo con datos. '.repeat(10).trim());
    const withRefs = `${'Cuerpo del artículo. '.repeat(30)}\n\n== Referencias ==\nUna cita.\n\n== Enlaces externos ==\nUn link.`;
    expect(trimArticle(withRefs, 5000)).not.toMatch(/Referencias|Una cita|Enlaces/);
  });
});

describe('tema genérico', () => {
  it('rota por fecha y siempre da un tema de la lista', () => {
    const a = genericTopicFor('2027-01-18');
    const b = genericTopicFor('2027-01-20');
    expect(GENERIC_TOPICS).toContain(a);
    expect(GENERIC_TOPICS).toContain(b);
    expect(a).not.toBe(b);
    expect(genericTopicFor('2027-01-18')).toBe(a);
  });
});

// --- fetchArticle -------------------------------------------------------------------------------

type Reply = { status: number; body: unknown };

function fakeFetch(replies: Reply[]) {
  const calls: { url: string; userAgent: string | undefined }[] = [];
  const impl = async (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => {
    calls.push({ url, userAgent: init?.headers?.['User-Agent'] });
    const next = replies.shift();
    if (!next) throw new Error('fetch falso: no esperaba otra llamada');
    return { ok: next.status >= 200 && next.status < 300, status: next.status, json: async () => next.body };
  };
  return { calls, impl };
}

describe('fetchArticle', () => {
  it('busca el tema y trae el primer artículo útil, con el User-Agent', async () => {
    const f = fakeFetch([
      { status: 200, body: SEARCH },
      { status: 200, body: OCTOPODA },
    ]);
    const a = await fetchArticle('Pulpos', f.impl, () => {});
    expect(a?.title).toBe('Octopoda');
    expect(f.calls).toHaveLength(2);
    expect(f.calls.every((c) => c.userAgent === WIKIPEDIA_USER_AGENT)).toBe(true);
  });

  it('si el primero es una desambiguación, prueba con el siguiente', async () => {
    const f = fakeFetch([
      { status: 200, body: SEARCH },
      { status: 200, body: MERCURIO },
      { status: 200, body: OCTOPODA },
    ]);
    const a = await fetchArticle('Pulpos', f.impl, () => {});
    expect(a?.title).toBe('Octopoda');
    expect(new URL(f.calls[2]?.url ?? '').searchParams.get('titles')).toBe('Los Pulpos');
  });

  it('sin resultados, con un 429 o con la red caída devuelve null y deja un log sin el tema', async () => {
    const lines: string[] = [];
    const log = (l: string) => lines.push(l);
    expect(await fetchArticle('Pulpos', fakeFetch([{ status: 200, body: { query: { search: [] } } }]).impl, log)).toBeNull();
    expect(await fetchArticle('Pulpos', fakeFetch([{ status: 429, body: {} }]).impl, log)).toBeNull();
    const down = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await fetchArticle('Pulpos', down, log)).toBeNull();
    expect(lines).toHaveLength(3);
    expect(lines.join('\n')).toMatch(/429/);
    // Los logs de Actions de un repo público se ven: el tema es un gusto suyo y no va al log.
    expect(lines.join('\n')).not.toMatch(/Pulpos/);
  });

  it('no prueba más de tres artículos', async () => {
    const f = fakeFetch([
      { status: 200, body: SEARCH },
      { status: 200, body: MERCURIO },
      { status: 200, body: MERCURIO },
      { status: 200, body: MERCURIO },
    ]);
    expect(await fetchArticle('Pulpos', f.impl, () => {})).toBeNull();
    expect(f.calls).toHaveLength(4);
  });
});
