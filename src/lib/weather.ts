import { z } from 'zod';
import type { HeatLevel, UvCategory, WeatherDay } from './types';

// Bloque 1 del episodio (SPEC.md §3): clima de CABA con Open-Meteo, sin clave.
// Todo lo que no es la llamada en sí es puro y se prueba con respuestas guardadas.
// Si algo falla, fetchWeather devuelve null y el episodio sale sin el bloque (CLAUDE.md, regla 4).

export const WEATHER_LOCATION = { latitude: -34.6037, longitude: -58.3816 } as const;
export const WEATHER_TIMEZONE = 'America/Argentina/Buenos_Aires';
export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 10_000;

export const DAILY_FIELDS = [
  'temperature_2m_max',
  'temperature_2m_min',
  'apparent_temperature_max',
  'apparent_temperature_min',
  'uv_index_max',
  'sunset',
] as const;

/**
 * Umbrales del aviso de calor, sobre la sensación térmica máxima. Son un criterio
 * de la app para decidir qué dice el bloque 1, no una alerta oficial.
 */
export const HEAT_WARM_FROM = 28;
export const HEAT_STRONG_FROM = 32;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** La dirección de un solo día, con la zona horaria de Buenos Aires para que sunset venga en hora local. */
export function forecastUrl(date: string): string {
  if (!DATE_RE.test(date)) throw new Error(`Fecha inválida: ${date}`);
  const params = new URLSearchParams({
    latitude: String(WEATHER_LOCATION.latitude),
    longitude: String(WEATHER_LOCATION.longitude),
    daily: DAILY_FIELDS.join(','),
    timezone: WEATHER_TIMEZONE,
    start_date: date,
    end_date: date,
  });
  return `${OPEN_METEO_URL}?${params.toString()}`;
}

const series = z.array(z.number().nullable());
const forecastSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_max: series,
    temperature_2m_min: series,
    apparent_temperature_max: series,
    apparent_temperature_min: series,
    uv_index_max: series,
    sunset: z.array(z.string().nullable()),
  }),
});

/** Escala de la OMS para el índice UV. */
export function uvCategory(uv: number): UvCategory {
  if (uv < 3) return 'low';
  if (uv < 6) return 'moderate';
  if (uv < 8) return 'high';
  if (uv < 11) return 'very_high';
  return 'extreme';
}

export function heatLevel(feelsMax: number): HeatLevel {
  if (feelsMax >= HEAT_STRONG_FROM) return 'strong';
  if (feelsMax >= HEAT_WARM_FROM) return 'warm';
  return 'none';
}

/** El atardecer como HH:MM. Open-Meteo lo manda como 2026-12-17T20:05 en la zona pedida. */
function sunsetTime(value: string): string | null {
  const match = /T(\d{2}:\d{2})/.exec(value);
  return match ? match[1] : null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Saca el día pedido de una respuesta de Open-Meteo. Devuelve null si la forma
 * no es la esperada, si el día no está o si le falta algún dato.
 */
export function parseForecast(json: unknown, date: string): WeatherDay | null {
  const parsed = forecastSchema.safeParse(json);
  if (!parsed.success) return null;
  const d = parsed.data.daily;
  const i = d.time.indexOf(date);
  if (i < 0) return null;

  const tempMax = d.temperature_2m_max[i];
  const tempMin = d.temperature_2m_min[i];
  const feelsMax = d.apparent_temperature_max[i];
  const feelsMin = d.apparent_temperature_min[i];
  const uv = d.uv_index_max[i];
  const sunsetRaw = d.sunset[i];
  if (tempMax == null || tempMin == null || feelsMax == null || feelsMin == null || uv == null || sunsetRaw == null) {
    return null;
  }
  const sunset = sunsetTime(sunsetRaw);
  if (!sunset) return null;

  return {
    date,
    temp_max: round1(tempMax),
    temp_min: round1(tempMin),
    feels_max: round1(feelsMax),
    feels_min: round1(feelsMin),
    uv_max: round1(uv),
    uv_category: uvCategory(uv),
    heat: heatLevel(feelsMax),
    sunset,
  };
}

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Trae el clima de un día. Nunca tira: cualquier falla deja un log y devuelve null. */
export async function fetchWeather(
  date: string,
  fetchImpl: FetchLike = fetch,
  log: (msg: string) => void = console.warn,
): Promise<WeatherDay | null> {
  try {
    const res = await fetchImpl(forecastUrl(date), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      log(`[clima] Open-Meteo respondió ${res.status}; el episodio sale sin el bloque del clima`);
      return null;
    }
    const day = parseForecast(await res.json(), date);
    if (!day) log('[clima] La respuesta no trae el día completo; el episodio sale sin el bloque del clima');
    return day;
  } catch (err) {
    const reason = err instanceof Error ? err.name : 'error';
    log(`[clima] No se pudo consultar Open-Meteo (${reason}); el episodio sale sin el bloque del clima`);
    return null;
  }
}
