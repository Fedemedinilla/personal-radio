import { describe, expect, it } from 'vitest';
import { BREATH_PHASES, CYCLE_MS, SESSION_MS, breathAt, formatRemaining } from '@/lib/breath';

// SPEC §5.1, Pausa: suspiro cíclico, dos tomas de aire por la nariz y una
// exhalación larga por la boca. Dos modos: 5 minutos o un rescate de 1 minuto.

describe('fases del suspiro cíclico', () => {
  it('son dos tomas de aire y una exhalación más larga que las dos juntas', () => {
    expect(BREATH_PHASES.map((p) => p.kind)).toEqual(['inhale', 'top-up', 'exhale']);
    const [inhale, topUp, exhale] = BREATH_PHASES;
    expect(exhale.ms).toBeGreaterThan(inhale.ms + topUp.ms);
    expect(CYCLE_MS).toBe(inhale.ms + topUp.ms + exhale.ms);
  });

  it('la planta se abre al tomar aire y se cierra al soltarlo', () => {
    const [inhale, topUp, exhale] = BREATH_PHASES;
    expect(inhale.to).toBeGreaterThan(inhale.from);
    expect(topUp.from).toBe(inhale.to);
    expect(topUp.to).toBeGreaterThan(topUp.from);
    expect(exhale.from).toBe(topUp.to);
    expect(exhale.to).toBe(inhale.from);
  });
});

describe('breathAt', () => {
  const [inhale, topUp] = BREATH_PHASES;

  it('arranca tomando aire, con la planta cerrada', () => {
    const b = breathAt(0, SESSION_MS.full);
    expect(b.phase.kind).toBe('inhale');
    expect(b.open).toBe(inhale.from);
    expect(b.done).toBe(false);
  });

  it('pasa a la segunda toma y después a la exhalación', () => {
    expect(breathAt(inhale.ms + 1, SESSION_MS.full).phase.kind).toBe('top-up');
    expect(breathAt(inhale.ms + topUp.ms + 1, SESSION_MS.full).phase.kind).toBe('exhale');
  });

  it('se repite en cada ciclo', () => {
    expect(breathAt(CYCLE_MS * 3 + 10, SESSION_MS.full).phase.kind).toBe('inhale');
  });

  it('la apertura va en línea entre el inicio y el final de la fase', () => {
    const b = breathAt(inhale.ms / 2, SESSION_MS.full);
    expect(b.open).toBeCloseTo((inhale.from + inhale.to) / 2, 5);
  });

  it('termina al cumplir el tiempo, sin cortar una exhalación por la mitad', () => {
    const rescue = SESSION_MS.rescue;
    expect(rescue % CYCLE_MS).toBe(0);
    expect(SESSION_MS.full % CYCLE_MS).toBe(0);
    expect(breathAt(rescue - 1, rescue).done).toBe(false);
    expect(breathAt(rescue, rescue).done).toBe(true);
    expect(breathAt(rescue + 5000, rescue).remainingMs).toBe(0);
  });

  it('los modos duran unos 5 minutos y 1 minuto', () => {
    expect(SESSION_MS.full).toBeGreaterThanOrEqual(4.5 * 60_000);
    expect(SESSION_MS.full).toBeLessThanOrEqual(5.5 * 60_000);
    expect(SESSION_MS.rescue).toBeGreaterThanOrEqual(50_000);
    expect(SESSION_MS.rescue).toBeLessThanOrEqual(70_000);
  });
});

describe('formatRemaining', () => {
  it.each([
    [300_000, '5:00'],
    [61_000, '1:01'],
    [59_001, '1:00'],
    [9_000, '0:09'],
    [0, '0:00'],
  ])('%i ms → %s', (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});
