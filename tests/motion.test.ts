import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prefersMotion } from '@/lib/motion';
import { FROND_LEAFLETS, FROND_VIEWBOX } from '@/components/illustrations';

// SPEC D11: animaciones livianas que se apagan con «Reducir movimiento».
const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

/** Saca los bloques @media que empiezan con `prefix`, respetando llaves anidadas. */
function stripMedia(source: string, prefix: string): { rest: string; blocks: string[] } {
  let rest = source;
  const blocks: string[] = [];
  for (let at = rest.indexOf(prefix); at !== -1; at = rest.indexOf(prefix)) {
    let depth = 0;
    let end = rest.indexOf('{', at);
    for (; end < rest.length; end++) {
      if (rest[end] === '{') depth++;
      if (rest[end] === '}' && --depth === 0) break;
    }
    blocks.push(rest.slice(at, end + 1));
    rest = rest.slice(0, at) + rest.slice(end + 1);
  }
  return { rest, blocks };
}

const motion = stripMedia(css, '@media (prefers-reduced-motion: no-preference)');
const reduced = stripMedia(css, '@media (prefers-reduced-motion: reduce)');

describe('animaciones y Reducir movimiento', () => {
  it('toda animación vive dentro de prefers-reduced-motion: no-preference', () => {
    expect(motion.blocks.length).toBeGreaterThan(0);
    expect(motion.rest).not.toMatch(/\banimation(-name)?\s*:/);
    expect(motion.rest).not.toMatch(/\btransition\s*:/);
  });

  it.each(['sway', 'leaf-fall', 'sprout-stem', 'sprout-leaf'])('existe @keyframes %s y alguna clase lo usa', (name) => {
    const all = motion.blocks.join('\n');
    expect(all).toContain(`@keyframes ${name}`);
    expect(all).toMatch(new RegExp(`animation:[^;]*\\b${name}\\b`));
  });

  it('la hoja que cae no queda pegada en pantalla con Reducir movimiento', () => {
    expect(reduced.blocks.join('\n')).toMatch(/\.leaf-fall\s*\{[^}]*display:\s*none/);
  });
});

describe('prefersMotion', () => {
  const media = (reduce: boolean) => (q: string) => ({ matches: q.includes('reduce') && reduce });

  it('anima si no se pidió reducir movimiento', () => {
    expect(prefersMotion(media(false))).toBe(true);
  });

  it('no anima si se pidió reducir movimiento', () => {
    expect(prefersMotion(media(true))).toBe(false);
  });

  it('no anima si no hay matchMedia (servidor)', () => {
    expect(prefersMotion(undefined)).toBe(false);
  });
});

describe('helecho', () => {
  it('tiene hojuelas a los dos lados, que achican hacia la punta y entran en el dibujo', () => {
    const [, , w, h] = FROND_VIEWBOX;
    expect(FROND_LEAFLETS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(FROND_LEAFLETS.map((l) => l.side))).toEqual(new Set([-1, 1]));
    for (const l of FROND_LEAFLETS) {
      expect(l.x - l.length).toBeGreaterThanOrEqual(0);
      expect(l.x + l.length).toBeLessThanOrEqual(w);
      expect(l.y - l.length).toBeGreaterThanOrEqual(0);
      expect(l.y + l.length).toBeLessThanOrEqual(h);
    }
    const first = FROND_LEAFLETS[0];
    const last = FROND_LEAFLETS[FROND_LEAFLETS.length - 1];
    expect(last.length).toBeLessThan(first.length);
  });
});
