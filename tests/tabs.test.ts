import { describe, expect, it } from 'vitest';
import { TABS, tabForPath } from '@/lib/tabs';
import { shouldShowWelcome } from '@/lib/welcome';

// SPEC §5.1: barra fija con Notas, Radio y Pausa; cada una con su color.
describe('pestañas', () => {
  it('son Notas, Radio y Pausa, en ese orden y con su color', () => {
    expect(TABS.map((t) => [t.label, t.href, t.color])).toEqual([
      ['Notas', '/', 'butter'],
      ['Radio', '/radio', 'sky'],
      ['Pausa', '/pausa', 'sage'],
    ]);
  });

  it.each([
    ['/', 'notas'],
    ['/radio', 'radio'],
    ['/radio/2026-12-18', 'radio'],
    ['/pausa', 'pausa'],
    ['/pausas', null],
    ['/fede', null],
    ['/sin-acceso', null],
  ])('%s → %s', (path, id) => {
    expect(tabForPath(path)?.id ?? null).toBe(id);
  });
});

// SPEC §5.1: la bienvenida aparece solo si la app se abre en una pestaña de Safari, sin instalar.
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const MAC_SAFARI = IPAD_DESKTOP_UA;
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

const base = { userAgent: IPHONE_SAFARI, maxTouchPoints: 5, standalone: false, displayStandalone: false, dismissed: false };

describe('shouldShowWelcome', () => {
  it('aparece en Safari del iPhone sin instalar', () => {
    expect(shouldShowWelcome(base)).toBe(true);
  });

  it('no aparece con la app instalada', () => {
    expect(shouldShowWelcome({ ...base, standalone: true })).toBe(false);
    expect(shouldShowWelcome({ ...base, displayStandalone: true })).toBe(false);
  });

  it('no aparece si ya se cerró', () => {
    expect(shouldShowWelcome({ ...base, dismissed: true })).toBe(false);
  });

  it('aparece en el iPad, que se presenta como Mac pero tiene pantalla táctil', () => {
    expect(shouldShowWelcome({ ...base, userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5 })).toBe(true);
  });

  it('no aparece en una Mac ni en Android: los pasos son de Safari en iOS', () => {
    expect(shouldShowWelcome({ ...base, userAgent: MAC_SAFARI, maxTouchPoints: 0 })).toBe(false);
    expect(shouldShowWelcome({ ...base, userAgent: ANDROID_CHROME })).toBe(false);
  });
});
