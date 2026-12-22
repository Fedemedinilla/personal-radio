import { expect, test, type Page } from '@playwright/test';
import { atNoonInBuenosAires, enterAsElla, expectNoA11yViolations, loginAsFede } from './helpers';

// voz-1: un reproductor único para las tres pestañas. El audio es un tono generado acá, sin datos de nadie.
function toneWav(seconds: number): Buffer {
  const rate = 8000;
  const samples = rate * seconds;
  const wav = Buffer.alloc(44 + samples);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  for (let i = 0; i < samples; i++) wav[44 + i] = 128 + Math.round(20 * Math.sin((2 * Math.PI * 220 * i) / rate));
  return wav;
}
const LONG = toneWav(60);
const SHORT = toneWav(2);

type AudioState = { src: string; paused: boolean; time: number };
const audios = (page: Page): Promise<AudioState[]> =>
  page.evaluate(() => Array.from(document.querySelectorAll('audio')).map((a) => ({ src: a.src, paused: a.paused, time: a.currentTime })));
const sounding = async (page: Page) => (await audios(page)).filter((a) => !a.paused);

type Setup = {
  songSeconds?: 'short' | 'long';
  /** Direcciones que Storage rechaza, como hace con una firma vencida. */
  rejects?: (url: string) => boolean;
  /** Salió un episodio más nuevo desde la visita anterior a Radio. */
  hasNewer?: () => boolean;
  /** Las canciones que devuelve la lista: Federico puede borrar una mientras suena. */
  songIds?: () => string[];
  /** Storage no firmó nada en este pedido: las direcciones llegan en null. */
  unsigned?: () => boolean;
};

/**
 * Simula la API y Storage. Como en producción, cada pedido de la lista trae direcciones firmadas
 * nuevas (token=1, token=2…). Devuelve cuántas veces se pidió cada lista.
 */
async function setup(page: Page, { songSeconds = 'long', rejects = () => false, hasNewer = () => false, songIds = () => ['s1', 's2'], unsigned = () => false }: Setup = {}) {
  const calls = { episodes: 0, songs: 0 };
  await page.addInitScript(() => {
    // Anota los mandos vigentes de la pantalla bloqueada, que el navegador no deja leer.
    const actions: Record<string, MediaSessionActionHandler | null> = {};
    Object.assign(window, { __actions: actions });
    const original = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      actions[action] = handler;
      original(action, handler);
    };
  });
  await page.route('**/api/notes', (r) => r.fulfill({ json: { notes: [] } }));
  await page.route('**/api/episodes', (r) => {
    calls.episodes++;
    const episode = (id: string, date: string, title: string) => ({
      id,
      publish_date: date,
      title,
      daily_phrase: `Frase de ${title}.`,
      summary_md: '',
      duration_sec: 60,
      audio_url: unsigned() ? null : `http://localhost:3100/__audio/${id}.wav?token=${calls.episodes}`,
    });
    const episodes = [episode('e2', '2026-12-16', 'Episodio nuevo'), episode('e1', '2026-12-14', 'Episodio viejo')];
    if (hasNewer()) episodes.unshift(episode('e3', '2026-12-18', 'Episodio recién salido'));
    return r.fulfill({ json: { episodes } });
  });
  await page.route('**/api/songs', (r) => {
    calls.songs++;
    const song = (id: string, title: string) => ({
      id,
      title,
      note: null,
      duration_sec: songSeconds === 'long' ? 60 : 2,
      audio_url: unsigned() ? null : `http://localhost:3100/__audio/${id}.wav?token=${calls.songs}`,
    });
    const songs = [song('s1', 'Primera'), song('s2', 'Segunda')].filter((s) => songIds().includes(s.id));
    return r.fulfill({ json: { songs } });
  });
  await page.route('**/__audio/**', (r) => {
    const url = r.request().url();
    if (rejects(url)) return r.fulfill({ status: 400, json: { statusCode: '400', error: 'InvalidJWT' } });
    const body = url.includes('/s') && songSeconds === 'short' ? SHORT : LONG;
    const range = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] ?? '');
    const headers = { 'accept-ranges': 'bytes', 'content-type': 'audio/wav' };
    if (!range) return r.fulfill({ body, headers });
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : body.length - 1;
    return r.fulfill({ status: 206, body: body.subarray(start, end + 1), headers: { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}` } });
  });
  return calls;
}

const goTo = async (page: Page, tab: 'Notas' | 'Radio' | 'Pausa') => {
  await page.getByRole('navigation').getByRole('link', { name: tab }).click();
  await expect(page.getByRole('heading', { level: 1, name: tab === 'Notas' ? 'Tus notas' : tab })).toBeVisible();
};

/** Hay una sola cosa sonando y su posición avanza. */
async function expectAdvancing(page: Page, src: string) {
  await expect.poll(async () => (await sounding(page)).map((a) => a.src)).toEqual([expect.stringContaining(src)]);
  const before = (await sounding(page))[0].time;
  await expect.poll(async () => (await sounding(page))[0]?.time ?? -1).toBeGreaterThan(before + 0.5);
}

const session = (page: Page) =>
  page.evaluate(() => {
    const actions = (window as unknown as { __actions: Record<string, unknown> }).__actions;
    return {
      title: navigator.mediaSession.metadata?.title,
      state: navigator.mediaSession.playbackState,
      actions: Object.keys(actions)
        .filter((a) => actions[a])
        .sort(),
    };
  });
const pressOnLockScreen = (page: Page, action: MediaSessionAction) =>
  page.evaluate((a) => (window as unknown as { __actions: Record<string, MediaSessionActionHandler | null> }).__actions[a]?.({ action: a }), action);

test.beforeEach(async ({ page }) => {
  await atNoonInBuenosAires(page);
});

test.describe('cambiar de pestaña no corta nada', () => {
  test('hay un solo <audio> en el documento', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await expect(page.getByRole('button', { name: 'Reproducir' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Escuchar Primera' })).toBeVisible();
    await expect(page.locator('audio')).toHaveCount(1);
  });

  test('el episodio sigue sonando en Notas y en Pausa', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Notas');
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Pausa');
    await expectAdvancing(page, 'e2.wav');
  });

  test('la canción sigue sonando en Notas y en Pausa', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await expectAdvancing(page, 's1.wav');
    await goTo(page, 'Notas');
    await expectAdvancing(page, 's1.wav');
    await goTo(page, 'Pausa');
    await expectAdvancing(page, 's1.wav');
  });

  test('al volver a Radio, el episodio sigue y la vista lo muestra', async ({ page }) => {
    const calls = await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await page.getByRole('button', { name: 'Adelantar 15 segundos' }).click();
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Notas');
    const before = calls.episodes;
    await goTo(page, 'Radio');
    // Radio vuelve a pedir la lista, con otra firma: no tiene que tocar lo que suena.
    await expect.poll(() => calls.episodes).toBeGreaterThan(before);
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    await expectAdvancing(page, 'e2.wav');
    expect((await sounding(page))[0].time).toBeGreaterThan(15);
    expect(Number(await page.getByRole('slider', { name: 'Posición del episodio' }).inputValue())).toBeGreaterThan(14);
  });

  test('al volver a Radio, la canción sigue y la vista la muestra', async ({ page }) => {
    const calls = await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Segunda' }).click();
    await expectAdvancing(page, 's2.wav');
    await goTo(page, 'Notas');
    const { songs: before } = calls;
    const { time } = (await sounding(page))[0];
    await goTo(page, 'Radio');
    await expect.poll(() => calls.songs).toBeGreaterThan(before);
    await expect(page.getByRole('button', { name: 'Pausar Segunda' })).toBeVisible();
    await expectAdvancing(page, 's2.wav');
    expect((await sounding(page))[0].time).toBeGreaterThan(time);
  });

  for (const paused of [false, true]) {
    test(`si sale un episodio nuevo, volver a Radio muestra el que ${paused ? 'quedó en pausa' : 'suena'}`, async ({ page }) => {
      let newer = false;
      const calls = await setup(page, { hasNewer: () => newer });
      await enterAsElla(page, '/radio');
      await page.getByRole('button', { name: 'Reproducir' }).click();
      await page.getByRole('button', { name: 'Velocidad: 1x' }).click();
      await expectAdvancing(page, 'e2.wav');
      await goTo(page, 'Notas');
      if (paused) await mini(page).getByRole('button', { name: 'Pausar' }).click();
      newer = true;
      const before = calls.episodes;
      await mini(page).getByRole('link', { name: 'Volver a Radio: Episodio nuevo' }).click();
      await expect.poll(() => calls.episodes).toBeGreaterThan(before);
      // El nuevo ya está en la lista de abajo: la respuesta llegó.
      await expect(page.getByRole('button', { name: 'Episodio recién salido' })).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: 'Episodio nuevo' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Velocidad: 1.25x' })).toBeVisible();
      await expect(mini(page)).toHaveCount(0);
      if (paused) await page.getByRole('button', { name: 'Reproducir' }).click();
      await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
      await expectAdvancing(page, 'e2.wav');
    });
  }

  test('si al volver a Radio Storage no firma, el episodio que suena conserva sus mandos', async ({ page }) => {
    let down = false;
    await setup(page, { unsigned: () => down });
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Notas');
    down = true;
    await goTo(page, 'Radio');
    // La respuesta sin firmas ya llegó: las canciones no están.
    await expect(page.getByRole('heading', { name: 'Tus canciones' })).toHaveCount(0);
    await expect(page.getByText('Este episodio salió solo escrito.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await expect.poll(() => sounding(page)).toEqual([]);
  });

  for (const [when, left] of [
    ['no queda ninguna', []],
    ['queda la otra', ['s1']],
  ] as const) {
    test(`si borran la canción que suena, en Radio se puede pausar igual: ${when}`, async ({ page }) => {
      let ids: readonly string[] = ['s1', 's2'];
      await setup(page, { songIds: () => [...ids] });
      await enterAsElla(page, '/radio');
      await page.getByRole('button', { name: 'Escuchar Segunda' }).click();
      await expectAdvancing(page, 's2.wav');
      await goTo(page, 'Notas');
      ids = left;
      await goTo(page, 'Radio');
      await expect(page.getByRole('button', { name: /Segunda/ })).toHaveCount(0);
      // Ninguna otra figura como la que suena.
      await expect(page.getByRole('button', { name: /^Pausar Primera/ })).toHaveCount(0);
      await expect(mini(page)).toContainText('Segunda');
      await mini(page).getByRole('button', { name: 'Pausar' }).click();
      await expect.poll(() => sounding(page)).toEqual([]);
    });
  }

  test('en Notas, la pantalla bloqueada conserva el título y los mandos del episodio', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Notas');
    expect(await session(page)).toEqual({
      title: 'Episodio nuevo',
      state: 'playing',
      actions: ['pause', 'play', 'seekbackward', 'seekforward', 'seekto'],
    });
    await pressOnLockScreen(page, 'pause');
    await expect.poll(() => sounding(page)).toEqual([]);
    await pressOnLockScreen(page, 'play');
    await expectAdvancing(page, 'e2.wav');
  });

  test('en Notas, la pantalla bloqueada conserva el título y los mandos de la canción', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await expectAdvancing(page, 's1.wav');
    await goTo(page, 'Notas');
    expect(await session(page)).toEqual({
      title: 'Primera',
      state: 'playing',
      actions: ['nexttrack', 'pause', 'play', 'previoustrack', 'seekto'],
    });
    await pressOnLockScreen(page, 'nexttrack');
    await expectAdvancing(page, 's2.wav');
    expect((await session(page)).title).toBe('Segunda');
  });

  test('en Notas, al terminar una canción pasa sola a la siguiente', async ({ page }) => {
    await setup(page, { songSeconds: 'short' });
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await goTo(page, 'Notas');
    await expect.poll(async () => (await sounding(page)).map((a) => a.src)).toEqual([expect.stringContaining('s2.wav')]);
    expect((await session(page)).title).toBe('Segunda');
  });
});

const mini = (page: Page) => page.getByRole('region', { name: 'Lo que estás escuchando' });

const eightNotes = async (page: Page) => {
  await page.route('**/api/notes', (r) =>
    r.fulfill({
      json: {
        notes: Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, content: `Nota ${i}`, color: 'sage', status: 'pending', created_at: '2026-12-16T12:00:00Z', updated_at: '2026-12-16T12:00:00Z' })),
      },
    }),
  );
};

test.describe('la barrita fuera de Radio', () => {
  test('pausa, sigue, vuelve a Radio y en pausa se cierra', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await expectAdvancing(page, 'e2.wav');
    await expect(mini(page)).toHaveCount(0);

    await goTo(page, 'Notas');
    await expect(mini(page)).toContainText('Episodio nuevo');
    // Sonando no se cierra: primero se pausa.
    await expect(mini(page).getByRole('button', { name: 'Cerrar el reproductor' })).toHaveCount(0);
    await mini(page).getByRole('button', { name: 'Pausar' }).click();
    await expect.poll(() => sounding(page)).toEqual([]);
    await mini(page).getByRole('button', { name: 'Seguir escuchando' }).click();
    await expectAdvancing(page, 'e2.wav');

    await mini(page).getByRole('link', { name: 'Volver a Radio: Episodio nuevo' }).click();
    await expect(page).toHaveURL(/\/radio$/);
    await expect(mini(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();

    await goTo(page, 'Pausa');
    await mini(page).getByRole('button', { name: 'Cerrar el reproductor' }).click();
    await expect(mini(page)).toHaveCount(0);
    // El foco no se pierde: queda en la pestaña actual.
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Pausa' })).toBeFocused();
    await goTo(page, 'Radio');
    expect(Number(await page.getByRole('slider', { name: 'Posición del episodio' }).inputValue())).toBeGreaterThan(0);
  });

  test('no aparece si no se escuchó nada', async ({ page }) => {
    await setup(page);
    await enterAsElla(page, '/radio');
    await expect(page.getByRole('button', { name: 'Reproducir' })).toBeVisible();
    await goTo(page, 'Notas');
    await expect(mini(page)).toHaveCount(0);
  });

  test('no tapa el final de la pantalla y se toca con 44 px', async ({ page }) => {
    await setup(page);
    await eightNotes(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await expectAdvancing(page, 's1.wav');
    await goTo(page, 'Notas');
    await mini(page).getByRole('button', { name: 'Pausar' }).click();
    for (const control of [
      mini(page).getByRole('button', { name: 'Seguir escuchando' }),
      mini(page).getByRole('link'),
      mini(page).getByRole('button', { name: 'Cerrar el reproductor' }),
    ]) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByText('Nota 7')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = (await page.getByRole('button', { name: 'Borrar' }).last().boundingBox())!;
    const bar = (await mini(page).boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
    // La respiración entra entera: «Terminar» queda arriba de la barrita, sin scroll.
    await goTo(page, 'Pausa');
    await page.getByRole('button', { name: '5 minutos' }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    const stop = (await page.getByRole('button', { name: 'Terminar' }).boundingBox())!;
    expect(stop.y + stop.height).toBeLessThanOrEqual((await mini(page).boundingBox())!.y);
  });

  test('al recorrer las notas con Tab, la barrita no tapa el foco', async ({ page }) => {
    await setup(page);
    await eightNotes(page);
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await goTo(page, 'Notas');
    await expect(page.getByText('Nota 7')).toBeVisible();
    await expect(mini(page)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Hecha' }).first().focus();
    const top = (await mini(page).boundingBox())!.y;
    let stops = 0;
    for (; stops < 60; stops++) {
      const box = await page.evaluate(() => {
        const focused = document.activeElement!;
        const { bottom } = focused.getBoundingClientRect();
        return { bottom, name: focused.textContent, inContent: focused.closest('main') !== null };
      });
      if (!box.inContent) break;
      expect(box.bottom, `«${box.name}», parada ${stops}`).toBeLessThanOrEqual(top);
      await page.keyboard.press('Tab');
    }
    // Pasó por los botones de las ocho notas y salió del contenido.
    expect(stops).toBeGreaterThanOrEqual(16);
    expect(stops).toBeLessThan(60);
  });

  for (const [when, iso] of [
    ['de día', '2026-12-16T15:00:00Z'],
    ['de noche', '2026-12-17T02:30:00Z'],
  ] as const) {
    test(`Notas y Pausa pasan axe con la barrita, ${when}`, async ({ page }) => {
      await setup(page);
      await page.clock.setFixedTime(new Date(iso));
      await enterAsElla(page, '/radio');
      await page.getByRole('button', { name: 'Reproducir' }).click();
      await expectAdvancing(page, 'e2.wav');
      if (when === 'de noche') await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
      await goTo(page, 'Notas');
      await expect(mini(page)).toBeVisible();
      await expectNoA11yViolations(page);
      await goTo(page, 'Pausa');
      await mini(page).getByRole('button', { name: 'Pausar' }).click();
      await expect(mini(page).getByRole('button', { name: 'Cerrar el reproductor' })).toBeVisible();
      await expectNoA11yViolations(page);
    });
  }
});

test.describe('direcciones firmadas vencidas', () => {
  test('al retomar a las 7 horas pide la lista una vez y sigue desde el mismo segundo', async ({ page }) => {
    let expired = false;
    const calls = await setup(page, { rejects: (url) => expired && url.endsWith('token=1') });
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Reproducir' }).click();
    await page.getByRole('button', { name: 'Adelantar 15 segundos' }).click();
    await expectAdvancing(page, 'e2.wav');
    await goTo(page, 'Notas');
    await mini(page).getByRole('button', { name: 'Pausar' }).click();
    const [{ time }] = await audios(page);
    expired = true;
    const before = calls.episodes;
    await page.clock.setFixedTime(new Date('2026-12-16T22:00:00Z'));
    await mini(page).getByRole('button', { name: 'Seguir escuchando' }).click();
    await expect.poll(async () => (await sounding(page)).map((a) => a.src)).toEqual([expect.not.stringMatching(/token=1$/)]);
    // Al cambiar src la posición vale 0 un instante: se espera a que pase el segundo donde quedó.
    await expect.poll(async () => (await sounding(page))[0]?.time ?? -1).toBeGreaterThan(time + 0.5);
    expect((await sounding(page))[0].time).toBeLessThan(time + 10);
    expect(calls.episodes).toBe(before + 1);
  });

  test('si la siguiente canción tiene la dirección vencida, la renueva y sigue sola', async ({ page }) => {
    const calls = await setup(page, { songSeconds: 'short', rejects: (url) => url.endsWith('s2.wav?token=1') });
    await enterAsElla(page, '/radio');
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await goTo(page, 'Notas');
    await expect.poll(async () => (await sounding(page)).map((a) => a.src)).toEqual([expect.stringContaining('s2.wav?token=2')]);
    await expect(mini(page)).toContainText('Segunda');
    expect(calls.songs).toBe(2);
  });

  test('si Storage rechaza todo, pide la lista una sola vez, avisa y pasa axe', async ({ page }) => {
    const calls = await setup(page, { rejects: () => true });
    await enterAsElla(page, '/radio');
    await expect(page.getByRole('button', { name: 'Escuchar Primera' })).toBeVisible();
    const before = calls.songs;
    await page.getByRole('button', { name: 'Escuchar Primera' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No pudimos seguir con el audio' })).toBeVisible();
    await expectNoA11yViolations(page);
    await goTo(page, 'Pausa');
    await expect(mini(page)).toContainText('No pudimos seguir con el audio');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = (await page.getByRole('button', { name: 'Rescate de 1 minuto' }).boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual((await mini(page).boundingBox())!.y);
    expect((await mini(page).boundingBox())!.height).toBeLessThanOrEqual(128);
    await expectNoA11yViolations(page);
    // Un segundo más: si hubiera un bucle, seguiría pidiendo.
    await page.waitForTimeout(1000);
    expect(calls.songs).toBe(before + 1);
  });
});

test('si el acceso dejó de valer, no dice que falta conexión: va a /sin-acceso', async ({ page, context }) => {
  let revoked = false;
  await setup(page, { rejects: () => revoked });
  await enterAsElla(page, '/radio');
  await page.getByRole('button', { name: 'Escuchar Primera' }).click();
  await expectAdvancing(page, 's1.wav');
  await goTo(page, 'Notas');
  revoked = true;
  await page.route('**/api/songs', (r) => r.fulfill({ status: 401, json: { error: 'Sin acceso' } }));
  await context.clearCookies();
  await pressOnLockScreen(page, 'nexttrack');
  await expect(page.getByRole('heading', { name: 'Esta radio es privada' })).toBeVisible();
});

test('/fede y /sin-acceso no llevan reproductor', async ({ page, context, baseURL }) => {
  await page.goto('/sin-acceso');
  await expect(page.getByRole('heading', { name: 'Esta radio es privada' })).toBeVisible();
  await expect(page.locator('audio')).toHaveCount(0);
  await loginAsFede(context, baseURL!);
  await page.route('**/api/fede/**', (r) => r.fulfill({ json: { notes: [], songs: [], topics: [], recommendations: [] } }));
  await page.goto('/fede');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('audio')).toHaveCount(0);
});
