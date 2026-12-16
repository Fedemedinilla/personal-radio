import { describe, expect, it } from 'vitest';
import { NOTE_MAX_LENGTH } from '@/lib/types';
import { composeNightNote, isNightTime, nightKey } from '@/lib/night';

// SPEC §5.1, modo noche: después de las 21 (hora de Buenos Aires, UTC-3).
const ba = (iso: string) => new Date(`${iso}-03:00`);

describe('isNightTime', () => {
  it.each([
    ['2026-12-16T21:00:00', true],
    ['2026-12-16T23:59:00', true],
    ['2026-12-17T00:30:00', true],
    ['2026-12-17T04:59:00', true],
    ['2026-12-17T05:00:00', false],
    ['2026-12-16T12:00:00', false],
    ['2026-12-16T20:59:00', false],
  ])('%s → %s', (iso, expected) => {
    expect(isNightTime(ba(iso))).toBe(expected);
  });

  it('usa la hora de Buenos Aires aunque el reloj del equipo esté en otra zona', () => {
    // 00:30 UTC del 17 son las 21:30 del 16 en Buenos Aires.
    expect(isNightTime(new Date('2026-12-17T00:30:00Z'))).toBe(true);
    // 21:30 UTC son las 18:30 en Buenos Aires.
    expect(isNightTime(new Date('2026-12-16T21:30:00Z'))).toBe(false);
  });
});

describe('nightKey', () => {
  it('la madrugada cuenta como la misma noche que empezó a las 21', () => {
    expect(nightKey(ba('2026-12-16T22:00:00'))).toBe('2026-12-16');
    expect(nightKey(ba('2026-12-17T02:00:00'))).toBe('2026-12-16');
  });

  it('cambia de noche a noche', () => {
    expect(nightKey(ba('2026-12-17T21:00:00'))).toBe('2026-12-17');
  });
});

describe('composeNightNote', () => {
  it('junta la cosa y su primer paso', () => {
    expect(composeNightNote('  Llamar al vete ', ' buscar el número ')).toBe('Llamar al vete\nPrimer paso: buscar el número');
  });

  it('sin primer paso queda solo la cosa', () => {
    expect(composeNightNote('Regar las plantas', '   ')).toBe('Regar las plantas');
  });

  it('sin la cosa no hay nota', () => {
    expect(composeNightNote('  ', 'algo')).toBeNull();
  });

  it('no pasa el largo máximo de una nota', () => {
    const note = composeNightNote('a'.repeat(400), 'b'.repeat(400));
    expect(note).not.toBeNull();
    expect(note!.length).toBeLessThanOrEqual(NOTE_MAX_LENGTH);
    expect(note!.startsWith('a'.repeat(400))).toBe(true);
  });
});
