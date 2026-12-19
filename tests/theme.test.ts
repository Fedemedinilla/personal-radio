import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { DAY_THEME_COLOR, NIGHT_THEME_COLOR, THEME_SCRIPT, themeFor } from '@/lib/theme';

// 21:00 en Buenos Aires es 00:00 UTC del día siguiente (UTC-3, sin horario de verano).
const at = (iso: string) => new Date(iso);

describe('themeFor', () => {
  it.each([
    ['2026-12-19T23:59:00Z', 'day'], // 20:59
    ['2026-12-20T00:00:00Z', 'night'], // 21:00
    ['2026-12-20T07:59:00Z', 'night'], // 04:59
    ['2026-12-20T08:00:00Z', 'day'], // 05:00
    ['2026-12-19T15:00:00Z', 'day'], // 12:00
  ])('%s es %s', (iso, theme) => {
    expect(themeFor(at(iso))).toBe(theme);
  });
});

/** Corre el script del <head> con un document mínimo y un reloj fijo. */
function runScript(iso: string) {
  const attrs: Record<string, string> = {};
  const meta = { content: DAY_THEME_COLOR, setAttribute: (_: string, v: string) => (meta.content = v) };
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date> | []) {
      super(...((args.length ? args : [iso]) as [string]));
    }
  }
  const document = {
    documentElement: {
      setAttribute: (k: string, v: string) => (attrs[k] = v),
      removeAttribute: (k: string) => delete attrs[k],
    },
    querySelectorAll: (sel: string) => (sel === 'meta[name="theme-color"]' ? [meta] : []),
  };
  runInNewContext(THEME_SCRIPT, { document, Date: FixedDate, Intl, setInterval: () => 0 });
  return { attrs, meta };
}

describe('THEME_SCRIPT', () => {
  it('de noche marca data-theme="night" y oscurece la barra de estado', () => {
    const { attrs, meta } = runScript('2026-12-20T02:30:00Z'); // 23:30
    expect(attrs['data-theme']).toBe('night');
    expect(meta.content).toBe(NIGHT_THEME_COLOR);
  });

  it('de día no deja data-theme y la barra queda en papel', () => {
    const { attrs, meta } = runScript('2026-12-19T15:00:00Z'); // 12:00
    expect(attrs['data-theme']).toBeUndefined();
    expect(meta.content).toBe(DAY_THEME_COLOR);
  });
});
