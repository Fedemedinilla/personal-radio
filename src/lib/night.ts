import { NOTE_MAX_LENGTH } from './types';

// Modo noche (SPEC §5.1): de las 21 a las 5, hora de Buenos Aires.
export const NIGHT_TZ = 'America/Argentina/Buenos_Aires';
export const NIGHT_STARTS = 21;
export const NIGHT_ENDS = 5;
const TZ = NIGHT_TZ;
const STEP_PREFIX = '\nPrimer paso: ';

function hourIn(date: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(date);
  return Number(hour);
}

export function isNightTime(date: Date): boolean {
  const h = hourIn(date);
  return h >= NIGHT_STARTS || h < NIGHT_ENDS;
}

/**
 * La fecha de la noche, con la forma AAAA-MM-DD: la madrugada cuenta como la
 * noche que empezó el día anterior. Sirve para que «Ahora no» dure una sola noche.
 */
export function nightKey(date: Date): string {
  const shifted = new Date(date.getTime() - NIGHT_ENDS * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    shifted,
  );
}

/** Una nota de noche: la cosa y, si hay, su primer paso. Nunca pasa el largo máximo. */
export function composeNightNote(thing: string, step: string): string | null {
  const t = thing.trim().slice(0, NOTE_MAX_LENGTH);
  if (!t) return null;
  const s = step.trim();
  if (!s) return t;
  const room = NOTE_MAX_LENGTH - t.length - STEP_PREFIX.length;
  if (room <= 0) return t;
  return `${t}${STEP_PREFIX}${s.slice(0, room)}`;
}
