import { expect, test, type Page, type Worker } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations } from './helpers';

// El aviso de la mañana. Suscribirse de verdad necesita el servicio de avisos, así que eso va simulado;
// el service worker, la notificación y la tarjeta son los reales.

const KEY = Buffer.alloc(65, 4).toString('base64url');
const ENDPOINT = 'https://web.push.apple.com/abc';

type Fake = { permission: NotificationPermission; answer: NotificationPermission; asked: number };

async function openRadio(page: Page, opts: { publicKey?: string | null; permission?: NotificationPermission; answer?: NotificationPermission } = {}) {
  const calls: { method: string; body: unknown }[] = [];
  await atNoonInBuenosAires(page);
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [] } }));
  await page.route('**/api/songs', (r) => r.fulfill({ json: { songs: [] } }));
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
  await page.route('**/api/push', (r) => {
    const method = r.request().method();
    if (method === 'GET') return r.fulfill({ json: { publicKey: opts.publicKey === undefined ? KEY : opts.publicKey } });
    calls.push({ method, body: r.request().postDataJSON() });
    return r.fulfill({ status: 204 });
  });
  await page.addInitScript(
    ({ permission, answer, endpoint }) => {
      const fake: Fake = { permission, answer, asked: 0 };
      (window as unknown as { fake: Fake }).fake = fake;
      Object.defineProperty(Notification, 'permission', { get: () => fake.permission });
      Notification.requestPermission = async () => {
        fake.asked++;
        fake.permission = fake.answer;
        return fake.answer;
      };
      let current: unknown = null;
      PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
      PushManager.prototype.subscribe = async (options) => {
        current = {
          endpoint,
          options: { applicationServerKey: (options?.applicationServerKey as Uint8Array).buffer },
          toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }),
          unsubscribe: async () => {
            current = null;
            return true;
          },
        };
        return current as PushSubscription;
      };
    },
    { permission: opts.permission ?? 'default', answer: opts.answer ?? 'granted', endpoint: ENDPOINT },
  );
  await enterAsElla(page, '/radio');
  await expect(page.getByRole('heading', { name: 'Todavía no hay episodios' })).toBeVisible();
  return calls;
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake.asked);
const activate = (page: Page) => page.getByRole('button', { name: 'Activar avisos', exact: true });
const deactivate = (page: Page) => page.getByRole('button', { name: 'Desactivar avisos' });

test('pide permiso recién con el toque, guarda la suscripción y se apaga con otro; pasa axe', async ({ page }) => {
  const calls = await openRadio(page);
  await expect(activate(page)).toBeVisible();
  expect(await asked(page)).toBe(0);
  expect(calls).toEqual([]);
  await expectNoA11yViolations(page);

  await activate(page).click();
  await expect(page.getByText('Activado. Te llega a la mañana')).toBeVisible();
  expect(calls).toEqual([{ method: 'POST', body: { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } } }]);
  await expectNoA11yViolations(page);

  await deactivate(page).click();
  await expect(activate(page)).toBeVisible();
  expect(calls[1]).toEqual({ method: 'DELETE', body: { endpoint: ENDPOINT } });
});

test('ya activado, al volver a abrir Radio repasa la suscripción sin pedir nada', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pr-push', 'on'));
  const calls = await openRadio(page, { permission: 'granted' });
  await expect(deactivate(page)).toBeVisible();
  await expect.poll(() => calls.map((c) => c.method)).toEqual(['POST']);
  expect(await asked(page)).toBe(0);
});

test('si dice que no, explica dónde se cambia y no insiste', async ({ page }) => {
  const calls = await openRadio(page, { answer: 'denied' });
  await activate(page).click();
  await expect(page.getByText('Los avisos están bloqueados')).toBeVisible();
  await expect(activate(page)).toHaveCount(0);
  expect(calls).toEqual([]);
  await expectNoA11yViolations(page);
});

test('sin las claves en el servidor la tarjeta no aparece', async ({ page }) => {
  const answered = page.waitForResponse('**/api/push');
  await openRadio(page, { publicKey: null });
  await answered;
  await expect(page.getByText('Aviso de la mañana')).toHaveCount(0);
});

test('/sw.js se baja sin la cookie', async ({ request }) => {
  const res = await request.get('/sw.js', { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('javascript');
});

test.describe('service worker', () => {
  type WorkerScope = {
    registration: ServiceWorkerRegistration;
    shown: { title: string; body?: string; tag?: string }[];
    closed: number;
    dispatchEvent(e: Event): boolean;
  };

  /** Activa el aviso y anota lo que muestra el worker: el Chromium de los tests no tiene notificaciones. */
  async function activeWorker(page: Page): Promise<Worker> {
    await openRadio(page);
    await activate(page).click();
    await expect(deactivate(page)).toBeVisible();
    const [worker] = page.context().serviceWorkers();
    await worker.evaluate(() => {
      const scope = globalThis as unknown as WorkerScope;
      scope.shown = [];
      scope.registration.showNotification = async (title, options) => {
        scope.shown.push({ title, body: options?.body, tag: options?.tag });
      };
    });
    return worker;
  }

  test('un push muestra el aviso, y uno ilegible igual muestra algo', async ({ page }) => {
    const worker = await activeWorker(page);
    const cdp = await page.context().newCDPSession(page);
    const registration = new Promise<string>((resolve) =>
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        if (registrations[0]) resolve(registrations[0].registrationId);
      }),
    );
    await cdp.send('ServiceWorker.enable');
    const registrationId = await registration;
    // Un push de verdad al worker, por el protocolo de Chrome.
    const push = (data: string) => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId, data });
    const shown = () => worker.evaluate(() => (globalThis as unknown as WorkerScope).shown);

    const message = { title: 'Ya está tu episodio de hoy', body: 'Edición miércoles', tag: 'episodio-2026-12-16' };
    await push(JSON.stringify(message));
    await expect.poll(shown).toEqual([message]);
    await push('no es json');
    await expect.poll(shown).toEqual([message, { title: 'Tu radio', body: 'Ya está el episodio de hoy.', tag: 'episodio' }]);
  });

  test('tocarlo con la app abierta en otra pestaña lleva a Radio sin recargar', async ({ page }) => {
    const worker = await activeWorker(page);
    await page.getByRole('link', { name: 'Pausa' }).click();
    await expect(page).toHaveURL(/\/pausa$/);
    await page.evaluate(() => Object.assign(window, { sameLoad: true }));
    await worker.evaluate(() => {
      const scope = globalThis as unknown as WorkerScope;
      scope.closed = 0;
      const event = new Event('notificationclick');
      // El navegador real entrega un NotificationEvent; acá alcanza con lo que usa sw.js.
      Object.assign(event, { notification: { close: () => scope.closed++ }, waitUntil: (p: Promise<unknown>) => p.catch(() => {}) });
      scope.dispatchEvent(event);
    });
    await expect(page).toHaveURL(/\/radio$/);
    expect(await page.evaluate(() => 'sameLoad' in window)).toBe(true);
    expect(await worker.evaluate(() => (globalThis as unknown as WorkerScope).closed)).toBe(1);
  });
});

test('al volver a la app después de un rato, Radio busca el episodio nuevo', async ({ page }) => {
  await openRadio(page);
  const episode = { id: 'e1', publish_date: '2026-12-18', title: 'El de hoy', daily_phrase: 'Frase.', summary_md: '', duration_sec: null, audio_url: null };
  await page.route('**/api/episodes', (r) => r.fulfill({ json: { episodes: [episode] } }));
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await comeBack();
  await expect(page.getByRole('heading', { name: 'Todavía no hay episodios' })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-18T10:31:00Z'));
  await comeBack();
  await expect(page.getByRole('heading', { name: 'El de hoy' })).toBeVisible();
});
