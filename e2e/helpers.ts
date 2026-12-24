import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { ADMIN_COOKIE, adminCookieValue } from '../src/lib/auth';

export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Corre axe sobre la página y falla con la lista de reglas rotas, si hay. */
export async function expectNoA11yViolations(page: Page) {
  // A mitad de una aparición el texto está semitransparente y axe mide un contraste que no es el final.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary).toEqual([]);
}

/** Entra con el link de invitación, como ella. La bienvenida se da por vista para que no tape la pantalla. */
export async function enterAsElla(page: Page, path = '/') {
  await page.addInitScript(() => localStorage.setItem('pr-welcome-dismissed', '1'));
  await page.goto(`${path}?key=${E2E_ENV.APP_ACCESS_TOKEN}`);
}

/** La sesión de admin, como si hubiera puesto el PIN (el login real consulta la base). */
export async function loginAsFede(context: BrowserContext, baseURL: string) {
  const value = await adminCookieValue(E2E_ENV.COOKIE_SECRET, E2E_ENV.ADMIN_PIN, Date.now());
  await context.addCookies([{ name: ADMIN_COOKIE, value, url: baseURL }]);
}

/** Fija la hora en Buenos Aires para que el modo noche no aparezca según cuándo corre CI. */
export async function atNoonInBuenosAires(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-16T15:00:00Z'));
}
