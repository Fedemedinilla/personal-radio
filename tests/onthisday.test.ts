import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONTHISDAY_MAX, fetchOnThisDay, isHeavy, onThisDayUrl, parseOnThisDay, pickEvents } from '@/lib/onthisday';
import { WIKIPEDIA_USER_AGENT } from '@/lib/wikipedia';

const FEED: unknown = JSON.parse(readFileSync(new URL('./fixtures/wikipedia/onthisday-01-18.json', import.meta.url), 'utf8'));

describe('onThisDayUrl', () => {
  it('pide los hechos del mes y el día del episodio, en Wikipedia en español', () => {
    expect(onThisDayUrl('2027-01-18')).toBe('https://es.wikipedia.org/api/rest_v1/feed/onthisday/events/01/18');
    expect(onThisDayUrl('2027-12-05')).toBe('https://es.wikipedia.org/api/rest_v1/feed/onthisday/events/12/05');
    expect(() => onThisDayUrl('18/01/2027')).toThrow();
  });
});

describe('isHeavy', () => {
  it('marca muertes, accidentes, violencia, guerras, desastres y política', () => {
    for (const text of [
      'en España, se produce un accidente ferroviario en Adamuz.',
      'un grupo de 8 rugbistas asesinan a un joven.',
      'se registra un tiroteo en el Colegio Americano del Noreste.',
      'Alemania lleva a cabo un ataque aéreo contra Londres.',
      'un violento terremoto destruye la ciudad venezolana de Cumaná.',
      'en Bergen (Noruega) un gran incendio destruye 600 casas.',
      'en Panamá, Ricardo Arias Espinosa se convierte en el nuevo presidente.',
      'el vuelo 20 de Capital Airlines se estrella contra una granja.',
      'Fallecen 40 personas.',
      'en un pozo bajo tierra del Sitio de pruebas atómicas de Nevada.',
    ]) {
      expect(isHeavy(text), text).toBe(true);
    }
  });

  it('deja pasar lo liviano y no se confunde con palabras parecidas', () => {
    for (const text of [
      'la selección española de waterpolo consigue la medalla de oro en los Mundiales de natación.',
      'en Perú, se lanza al mercado peruano, la Inca Kola.',
      'en Barcelona se constituye la Conferencia Físico-Matemática Experimental.', // «mata» dentro de «Matemática»
      'se inaugura el Museo Marítimo de Barcelona.',
    ]) {
      expect(isHeavy(text), text).toBe(false);
    }
  });
});

describe('parseOnThisDay y pickEvents', () => {
  it('saca año, texto y un poco de contexto de la primera página', () => {
    const events = parseOnThisDay(FEED);
    expect(events).toHaveLength(62);
    const museo = events.find((e) => e.text.includes('Museo Marítimo'));
    expect(museo?.year).toBe(1941);
    expect(museo?.context?.length ?? 0).toBeGreaterThan(0);
    expect(parseOnThisDay({ nada: true })).toEqual([]);
  });

  it('se queda con hasta cinco hechos livianos, repartidos en el tiempo y siempre los mismos', () => {
    const picked = pickEvents(parseOnThisDay(FEED));
    expect(picked.length).toBe(ONTHISDAY_MAX);
    expect(picked.every((e) => !isHeavy(e.text))).toBe(true);
    const years = picked.map((e) => e.year);
    expect(Math.max(...years) - Math.min(...years)).toBeGreaterThan(100);
    expect(pickEvents(parseOnThisDay(FEED))).toEqual(picked);
  });

  it('mira las páginas enteras: un texto neutro con una página pesada queda afuera', () => {
    // El 21/12 el feed trae «Vuelo 103 de Pan Am» solo, y lo pesado está en la página, después
    // de los primeros 300 caracteres y en la descripción.
    const feed = {
      events: [
        {
          text: 'Vuelo 103 de Pan Am.',
          year: 1988,
          pages: [
            {
              description: 'vuelo entre Londres y Nueva York derribado en el Reino Unido por una bomba',
              extract: `${'El Vuelo 103 de Pan Am era un vuelo regular internacional entre Fráncfort y Detroit. '.repeat(4)}Fue víctima de un atentado terrorista.`,
            },
          ],
        },
        { text: 'se inaugura el Museo Marítimo de Barcelona.', year: 1941, pages: [{ extract: 'Un museo en las Atarazanas.' }] },
      ],
    };
    expect(pickEvents(parseOnThisDay(feed)).map((e) => e.year)).toEqual([1941]);
  });

  it('si todos son pesados, no queda ninguno', () => {
    expect(pickEvents([{ year: 1943, text: 'un ataque aéreo', context: null }])).toEqual([]);
  });
});

describe('fetchOnThisDay', () => {
  it('trae el feed con el User-Agent y devuelve los elegidos', async () => {
    const agents: (string | undefined)[] = [];
    const impl = async (_url: string, init?: { headers?: Record<string, string> }) => {
      agents.push(init?.headers?.['User-Agent']);
      return { ok: true, status: 200, json: async () => FEED };
    };
    const events = await fetchOnThisDay('2027-01-18', impl, () => {});
    expect(events).toHaveLength(ONTHISDAY_MAX);
    expect(agents).toEqual([WIKIPEDIA_USER_AGENT]);
  });

  it('con un error o con la red caída devuelve una lista vacía y deja el log', async () => {
    const lines: string[] = [];
    const busy = async () => ({ ok: false, status: 429, json: async () => ({}) });
    const down = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await fetchOnThisDay('2027-01-18', busy, (l) => lines.push(l))).toEqual([]);
    expect(await fetchOnThisDay('2027-01-18', down, (l) => lines.push(l))).toEqual([]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/429/);
  });
});
