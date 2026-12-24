// Lógica pura de la pestaña Radio (SPEC §5.1 y diseno-5), para probarla sin navegador.
const TZ = 'America/Argentina/Buenos_Aires';

export const SPEEDS = [1, 1.25, 1.5] as const;
export const SEEK_STEP_SEC = 15;

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function nextSpeed(current: number): number {
  const i = SPEEDS.findIndex((s) => s === current);
  return i === -1 ? SPEEDS[0] : SPEEDS[(i + 1) % SPEEDS.length];
}

/** La posición nueva después de ±15 s, sin pasarse del principio ni del final (si se sabe cuánto dura). */
export function clampSeek(current: number, delta: number, duration: number): number {
  const next = Math.max(0, current + delta);
  return Number.isFinite(duration) ? Math.min(next, duration) : next;
}

/** El segundo que le toca a un punto de la barra de posición, a `x` px de su comienzo. */
export function seekTimeAt(x: number, width: number, total: number): number {
  return width > 0 ? Math.min(Math.max(x / width, 0), 1) * total : 0;
}

/** «Lunes 18 de enero». */
export function episodeDateLabel(date: string): string {
  const label = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(',', '');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export type LightPhase = 'morning' | 'afternoon' | 'dusk' | 'night';

/** La luz entre hojas sigue al sol de Buenos Aires: mañana, tarde, atardecer y noche. */
export function lightPhase(date: Date): LightPhase {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(date));
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  if (h >= 18 && h < 21) return 'dusk';
  return 'night';
}
