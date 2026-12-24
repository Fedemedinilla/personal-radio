import { describe, expect, it } from 'vitest';
import { clampSeek, episodeDateLabel, formatTime, lightPhase, nextSpeed, seekTimeAt, SPEEDS } from '@/lib/radio';

describe('reproductor', () => {
  it('formatea el tiempo como m:ss, y sin datos muestra 0:00', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.7)).toBe('1:05');
    expect(formatTime(301)).toBe('5:01');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('0:00');
  });

  it('la velocidad da la vuelta: 1x, 1.25x, 1.5x y otra vez 1x', () => {
    expect(SPEEDS).toEqual([1, 1.25, 1.5]);
    expect(nextSpeed(1)).toBe(1.25);
    expect(nextSpeed(1.25)).toBe(1.5);
    expect(nextSpeed(1.5)).toBe(1);
    expect(nextSpeed(2)).toBe(1);
  });

  it('la barra de posición da el segundo del punto tocado, sin salirse de los bordes', () => {
    expect(seekTimeAt(50, 200, 180)).toBe(45);
    expect(seekTimeAt(-10, 200, 180)).toBe(0);
    expect(seekTimeAt(230, 200, 180)).toBe(180);
    expect(seekTimeAt(10, 0, 180)).toBe(0);
  });

  it('±15 s no se pasa del principio ni del final', () => {
    expect(clampSeek(5, -15, 300)).toBe(0);
    expect(clampSeek(100, 15, 300)).toBe(115);
    expect(clampSeek(295, 15, 300)).toBe(300);
    expect(clampSeek(10, 15, Number.NaN)).toBe(25);
  });

  it('la fecha del episodio se lee en castellano', () => {
    expect(episodeDateLabel('2027-01-18')).toBe('Lunes 18 de enero');
  });
});

describe('luz entre hojas', () => {
  // Hora de Buenos Aires (UTC-3).
  const at = (hhmm: string) => new Date(`2027-01-18T${hhmm}:00-03:00`);
  it('cambia con la hora del día', () => {
    expect(lightPhase(at('07:30'))).toBe('morning');
    expect(lightPhase(at('11:59'))).toBe('morning');
    expect(lightPhase(at('12:00'))).toBe('afternoon');
    expect(lightPhase(at('17:59'))).toBe('afternoon');
    expect(lightPhase(at('18:00'))).toBe('dusk');
    expect(lightPhase(at('20:59'))).toBe('dusk');
    expect(lightPhase(at('21:00'))).toBe('night');
    expect(lightPhase(at('04:59'))).toBe('night');
    expect(lightPhase(at('05:00'))).toBe('morning');
  });
});
