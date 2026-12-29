import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { ADMIN_COOKIE, adminCookieValue } from '../src/lib/auth';
import type { BoardNote, NoteVault, SealedNote } from '../src/lib/types';
import { deriveKey, openNote, sealCheck, sealNote } from '../src/lib/vault';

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

/** Entra con el link de invitación, como ella. La bienvenida y el mensaje de privacidad se dan por vistos. */
export async function enterAsElla(page: Page, path = '/') {
  await page.addInitScript(() => {
    localStorage.setItem('pr-welcome-dismissed', '1');
    localStorage.setItem('pr-privacy-seen-1', '1');
  });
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

export const NOTES_CODE = 'ABCD2345EFGH6789JKMN0123';
const VAULT_ID = '00000000-0000-4000-8000-000000000001';

export interface FakeNotes {
  vault: NoteVault | null;
  notes: SealedNote[];
  /** Cada cuerpo que salió del teléfono, tal cual. */
  sent: string[];
  /** Abre lo guardado con la clave del teléfono, como prueba de que se cifró bien. */
  read: () => Promise<unknown[]>;
}

/**
 * Un servidor de notas de mentira que, como el real, solo guarda texto cifrado (SPEC D12).
 * `phone` dice qué tiene el teléfono: la clave, nada con notas ya guardadas, o nada de nada.
 */
export async function fakeNotes(
  page: Page,
  notes: Pick<BoardNote, 'content' | 'color'>[] = [],
  phone: 'has-key' | 'no-key' | 'new' = 'has-key',
): Promise<FakeNotes> {
  const key = await deriveKey(NOTES_CODE, VAULT_ID);
  const server: FakeNotes = {
    vault: phone === 'new' ? null : { id: VAULT_ID, key_check: await sealCheck(key) },
    notes: await Promise.all(
      notes.map(async (n, i) => {
        const id = `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`;
        return { id, payload: await sealNote(key, id, { ...n, status: 'pending' }) };
      }),
    ),
    sent: [],
    read: () => Promise.all(server.notes.map((n) => openNote(key, n.id, n.payload))),
  };
  if (phone === 'has-key') {
    await page.addInitScript((stored) => localStorage.setItem('pr-notes-key', stored), JSON.stringify({ vaultId: VAULT_ID, code: NOTES_CODE }));
  }
  await page.route('**/api/notes', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { vault: server.vault, notes: server.notes } });
    server.sent.push(r.request().postData() ?? '');
    const { id, payload } = r.request().postDataJSON() as SealedNote;
    server.notes.unshift({ id, payload });
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/notes/vault', (r) => {
    server.sent.push(r.request().postData() ?? '');
    const creating = r.request().method() === 'POST';
    server.vault = creating ? (r.request().postDataJSON() as NoteVault) : null;
    if (!creating) server.notes = [];
    return r.fulfill({ status: 204 });
  });
  await page.route(/\/api\/notes\/[0-9a-f-]{36}$/, (r) => {
    const id = r.request().url().split('/').pop() ?? '';
    if (r.request().method() === 'DELETE') server.notes = server.notes.filter((n) => n.id !== id);
    else {
      server.sent.push(r.request().postData() ?? '');
      const { payload } = r.request().postDataJSON() as SealedNote;
      server.notes = server.notes.map((n) => (n.id === id ? { id, payload } : n));
    }
    return r.fulfill({ status: 204 });
  });
  return server;
}
