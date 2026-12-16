// Pausa (SPEC §5.1): suspiro cíclico. Dos tomas de aire por la nariz, la
// segunda corta para llenar del todo, y una exhalación larga por la boca.
// `open` es cuánto se abre la planta del aro: de 0 (cerrada) a 1 (abierta).

export type BreathKind = 'inhale' | 'top-up' | 'exhale';

export type BreathPhase = {
  kind: BreathKind;
  label: string;
  ms: number;
  from: number;
  to: number;
};

export const BREATH_PHASES: readonly BreathPhase[] = [
  { kind: 'inhale', label: 'Tomá aire por la nariz', ms: 2500, from: 0.35, to: 0.85 },
  { kind: 'top-up', label: 'Un poco más', ms: 1000, from: 0.85, to: 1 },
  { kind: 'exhale', label: 'Soltalo despacio por la boca', ms: 6500, from: 1, to: 0.35 },
];

export const CYCLE_MS = BREATH_PHASES.reduce((sum, p) => sum + p.ms, 0);

/** Los dos modos terminan al final de un ciclo, nunca a mitad de una exhalación. */
export const SESSION_MS = {
  full: 30 * CYCLE_MS,
  rescue: 6 * CYCLE_MS,
} as const;

export type SessionMode = keyof typeof SESSION_MS;

export type BreathState = {
  phase: BreathPhase;
  /** De 0 a 1 dentro de la fase. */
  progress: number;
  open: number;
  remainingMs: number;
  done: boolean;
};

export function breathAt(elapsedMs: number, totalMs: number): BreathState {
  const elapsed = Math.max(0, elapsedMs);
  const done = elapsed >= totalMs;
  const remainingMs = Math.max(0, totalMs - elapsed);
  let t = done ? 0 : elapsed % CYCLE_MS;
  for (const phase of BREATH_PHASES) {
    if (t < phase.ms) {
      const progress = t / phase.ms;
      return { phase, progress, open: phase.from + (phase.to - phase.from) * progress, remainingMs, done };
    }
    t -= phase.ms;
  }
  const first = BREATH_PHASES[0];
  return { phase: first, progress: 0, open: first.from, remainingMs, done };
}

export function formatRemaining(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
