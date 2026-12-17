import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  DAILY_FIELDS,
  HEAT_STRONG_FROM,
  HEAT_WARM_FROM,
  fetchWeather,
  forecastUrl,
  heatLevel,
  parseForecast,
  uvCategory,
} from '@/lib/weather';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/open-meteo/${name}.json`, import.meta.url), 'utf8'));

describe('forecastUrl', () => {
  it('pide CABA, los campos del SPEC y un solo día en hora de Buenos Aires', () => {
    const url = new URL(forecastUrl('2027-01-15'));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('-34.6037');
    expect(url.searchParams.get('longitude')).toBe('-58.3816');
    expect(url.searchParams.get('daily')?.split(',')).toEqual([...DAILY_FIELDS]);
    expect(url.searchParams.get('timezone')).toBe('America/Argentina/Buenos_Aires');
    expect(url.searchParams.get('start_date')).toBe('2027-01-15');
    expect(url.searchParams.get('end_date')).toBe('2027-01-15');
  });

  it('no arma la dirección con una fecha mal formada', () => {
    expect(() => forecastUrl('15/01/2027')).toThrow();
    expect(() => forecastUrl('2027-01-15&latitude=0')).toThrow();
  });
});

describe('parseForecast con respuestas guardadas', () => {
  it('un día de calor fuerte: redondea, marca calor fuerte y UV extremo', () => {
    expect(parseForecast(fixture('verano-calor'), '2027-01-15')).toEqual({
      date: '2027-01-15',
      temp_max: 33.4,
      temp_min: 22.1,
      feels_max: 36.9,
      feels_min: 24.3,
      uv_max: 11.4,
      uv_category: 'extreme',
      heat: 'strong',
      sunset: '20:08',
    });
  });

  it('elige el día pedido entre varios y en invierno no avisa calor', () => {
    const day = parseForecast(fixture('invierno'), '2027-07-10');
    expect(day).toMatchObject({ date: '2027-07-10', feels_max: 13, uv_category: 'low', heat: 'none', sunset: '18:05' });
  });

  it('si falta un dato, el día no existe o la forma no es la esperada, devuelve null', () => {
    expect(parseForecast(fixture('dato-faltante'), '2027-03-01')).toBeNull();
    expect(parseForecast(fixture('invierno'), '2027-07-11')).toBeNull();
    expect(parseForecast({ error: true, reason: 'Invalid' }, '2027-07-09')).toBeNull();
    expect(parseForecast(null, '2027-07-09')).toBeNull();
  });
});

describe('umbrales', () => {
  it('UV con la escala de la OMS, en sus bordes', () => {
    expect([0, 2.9, 3, 5.9, 6, 7.9, 8, 10.9, 11].map(uvCategory)).toEqual([
      'low',
      'low',
      'moderate',
      'moderate',
      'high',
      'high',
      'very_high',
      'very_high',
      'extreme',
    ]);
  });

  it('calor según la sensación térmica máxima, en sus bordes', () => {
    expect(heatLevel(HEAT_WARM_FROM - 0.1)).toBe('none');
    expect(heatLevel(HEAT_WARM_FROM)).toBe('warm');
    expect(heatLevel(HEAT_STRONG_FROM - 0.1)).toBe('warm');
    expect(heatLevel(HEAT_STRONG_FROM)).toBe('strong');
  });
});

describe('fetchWeather sin red', () => {
  const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });

  it('con una respuesta buena devuelve el día y llama a la dirección de forecastUrl', async () => {
    const fake = vi.fn(ok(fixture('verano-calor')));
    const day = await fetchWeather('2027-01-15', fake, () => {});
    expect(day?.heat).toBe('strong');
    expect(fake).toHaveBeenCalledWith(forecastUrl('2027-01-15'), expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('un 500, una respuesta incompleta o un error de red devuelven null y dejan un log', async () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);
    expect(await fetchWeather('2027-01-15', async () => ({ ok: false, status: 500, json: async () => ({}) }), log)).toBeNull();
    expect(await fetchWeather('2027-03-01', ok(fixture('dato-faltante')), log)).toBeNull();
    expect(
      await fetchWeather(
        '2027-01-15',
        async () => {
          throw new TypeError('fetch failed');
        },
        log,
      ),
    ).toBeNull();
    expect(logs).toHaveLength(3);
    expect(logs.every((m) => m.startsWith('[clima]') && m.includes('sin el bloque del clima'))).toBe(true);
  });

  it('una fecha mal formada no llega a llamar', async () => {
    const fake = vi.fn(ok({}));
    expect(await fetchWeather('mañana', fake, () => {})).toBeNull();
    expect(fake).not.toHaveBeenCalled();
  });
});
