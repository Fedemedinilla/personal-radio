import { ResponseError, type Gateway } from '@fedemedinilla/claude-gateway';
import { describe, expect, it } from 'vitest';
import { MAINSTREAM_RULE, type FilmCandidate } from '@/lib/documentary';
import { findPremiere, introsUrl, isPremiereDay, parseIntros, parsePremieres, premieresUrl, wikidataPremieres } from '@/lib/premieres';

const FILMS: FilmCandidate[] = [
  { title: 'Werwulf', intro: 'Película de terror.' },
  { title: 'Jumanji: Open World', intro: 'Comedia de aventuras.' },
];

function setup(reply: { choice: number | null } | Error, films = FILMS) {
  const asked: string[] = [];
  const lines: string[] = [];
  const gateway = {
    structured: async (_s: unknown, req: { messages: { content: string }[]; system: string[] }) => {
      asked.push(req.messages[0].content);
      expect(req.system.join('\n')).toContain(MAINSTREAM_RULE);
      if (reply instanceof Error) throw reply;
      return { data: reply };
    },
  } as unknown as Gateway;
  const source = { list: async () => films, article: async (title: string) => ({ title, url: '', text: 'x' }) };
  const run = (used: string[] = []) =>
    findPremiere({ gateway, source, task: 't', jobId: 'j', log: (l) => lines.push(l) }, '2026-12-25', used);
  return { run, asked, lines };
}

describe('findPremiere', () => {
  it('Claude lee la lista y elige una; el log no la nombra', async () => {
    const { run, asked, lines } = setup({ choice: 2 });
    expect((await run())?.title).toBe('Jumanji: Open World');
    expect(asked[0]).toContain('1. Werwulf: Película de terror.');
    expect(lines.join('\n')).not.toMatch(/Jumanji|Werwulf/);
  });

  it('sin ninguna que vaya, con un número fuera de la lista o una respuesta inválida, no hay estreno', async () => {
    const invalid = Object.assign(Object.create(ResponseError.prototype) as ResponseError, { code: 'invalid_output' });
    for (const reply of [{ choice: null }, { choice: 0 }, { choice: 3 }, invalid]) expect(await setup(reply).run()).toBeNull();
  });

  it('no repite las que ya salieron y, si no queda ninguna, no llama a Claude', async () => {
    const one = setup({ choice: 1 });
    expect((await one.run(['werwulf']))?.title).toBe('Jumanji: Open World');
    const none = setup({ choice: 1 });
    expect(await none.run(['Werwulf', 'Jumanji: Open World'])).toBeNull();
    expect(none.asked).toEqual([]);
  });
});

describe('Wikidata y Wikipedia', () => {
  it('solo los viernes', () => {
    expect(['2026-12-25', '2026-12-28', '2026-12-30'].map(isPremiereDay)).toEqual([true, false, false]);
  });

  it('busca los últimos 90 días y nada que todavía no se estrenó', () => {
    const q = new URL(premieresUrl('2027-01-01')).searchParams.get('query') ?? '';
    expect(q).toContain('"2026-10-03T00:00:00Z"');
    expect(q).toContain('"2027-01-01T00:00:00Z"');
    expect(() => premieresUrl('x"')).toThrow();
  });

  it('saca los títulos sin repetir y ordena las introducciones como los títulos', () => {
    const bindings = ['B', 'A', 'B', 'C'].map((value) => ({ title: { type: 'literal', value } }));
    expect(parsePremieres({ results: { bindings } })).toEqual(['B', 'A', 'C']);
    const pages = [{ title: 'A', extract: 'a' }, { title: 'B', extract: 'b' }, { title: 'C' }];
    expect(parseIntros({ query: { pages } }, ['B', 'A', 'C'])).toEqual([{ title: 'B', intro: 'b' }, { title: 'A', intro: 'a' }]);
    expect(new URL(introsUrl(['B', 'A'])).searchParams.get('titles')).toBe('B|A');
  });

  it('sin estrenos no consulta Wikipedia', async () => {
    const urls: string[] = [];
    const source = wikidataPremieres(async (url) => {
      urls.push(url);
      return { ok: true, status: 200, json: async () => ({ results: { bindings: [] } }) };
    });
    expect(await source.list('2026-12-25')).toEqual([]);
    expect(urls).toHaveLength(1);
  });
});
