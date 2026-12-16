import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Contraste WCAG 2.x de los pares de color que usa la app (SPEC §5.2).
// Lee los tokens de globals.css, así el test sigue a la paleta real.
const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

function token(name: string): string {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`Falta el token --color-${name}`);
  return m[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT: Array<[fg: string, bg: string]> = [
  ['ink', 'paper'],
  ['muted', 'paper'],
  ['leaf-deep', 'paper'],
  ['paper', 'leaf'],
  ['ink', 'fern'],
  ['leaf-deep', 'fern'],
  ...['butter', 'blush', 'sage', 'sky', 'lavender'].flatMap((c): Array<[string, string]> => [
    ['ink', c],
    ['muted', c],
    // «Se la mandaste a Fede.» sobre la nota nueva
    ['leaf-deep', c],
  ]),
  ['forest-text', 'forest'],
  ['forest-muted', 'forest'],
  ['forest-text', 'forest-leaf'],
  ['forest-muted', 'forest-leaf'],
  ['sun', 'forest'],
  ['sun', 'forest-leaf'],
  ['forest', 'sun'],
];

// Íconos y decoración: 3:1 contra su fondo (WCAG 1.4.11).
const GRAPHIC: Array<[fg: string, bg: string]> = [
  ['leaf', 'paper'],
  ['moss', 'paper'],
  ['moss', 'forest'],
  // Ícono de la pestaña activa sobre su color (Notas, Radio y Pausa)
  ['leaf-deep', 'butter-edge'],
  ['leaf-deep', 'sky-edge'],
  ['leaf-deep', 'sage-edge'],
];

describe('paleta botánica', () => {
  it.each(TEXT)('texto %s sobre %s llega a 4,5:1', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAPHIC)('gráfico %s sobre %s llega a 3:1', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
