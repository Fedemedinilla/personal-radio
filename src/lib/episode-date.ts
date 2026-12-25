// Qué día sale el próximo episodio (SPEC D2): lunes, miércoles y viernes, en hora de Buenos Aires.
// El pipeline corre la noche anterior, así que siempre es el próximo de esos días después de hoy.
export const EPISODE_TIMEZONE = 'America/Argentina/Buenos_Aires';
const EPISODE_WEEKDAYS = new Set([1, 3, 5]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** La fecha de hoy en Buenos Aires, YYYY-MM-DD. */
export function localDate(now: Date, timeZone = EPISODE_TIMEZONE): string {
  // en-CA da YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function isEpisodeDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** El próximo día de episodio después de hoy. */
export function nextEpisodeDate(now: Date): string {
  const d = new Date(`${localDate(now)}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (!EPISODE_WEEKDAYS.has(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

/**
 * El episodio de una corrida por horario. El cron cae a las 01:07 UTC del mismo día del episodio, así que
 * la fecha es la de UTC. Con nextEpisodeDate, un atraso de GitHub pasada la medianoche de Buenos Aires
 * saltearía el episodio de esa mañana.
 */
export function scheduledEpisodeDate(now: Date): string {
  return EPISODE_WEEKDAYS.has(now.getUTCDay()) ? now.toISOString().slice(0, 10) : nextEpisodeDate(now);
}
