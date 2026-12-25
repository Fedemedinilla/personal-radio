import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_COOKIE, adminCookieValue } from '@/lib/auth';
import { DispatchError, dispatchEpisode, episodeRunInProgress, EPISODE_WORKFLOW } from '@/lib/episode-dispatch';

const TOKEN = 'github_pat_' + 'x'.repeat(30);
const REPO = 'dueno/personal-radio';

type Call = { url: string; init: RequestInit };
function fakeFetch(responses: Array<Response | (() => Response)>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('sin respuesta preparada');
    return typeof next === 'function' ? next() : next;
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}
const runs = (total: number) => Response.json({ total_count: total, workflow_runs: [] });

describe('dispatchEpisode', () => {
  it('pide el workflow del episodio en main, con el token en el header y los inputs como texto', async () => {
    const { fetch, calls } = fakeFetch([new Response(null, { status: 204 })]);
    await dispatchEpisode({ token: TOKEN, repo: REPO, fetch }, { force: true });
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls;
    expect(url).toBe(`https://api.github.com/repos/${REPO}/actions/workflows/${EPISODE_WORKFLOW}/dispatches`);
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(headers.get('accept')).toBe('application/vnd.github+json');
    expect(JSON.parse(String(init.body))).toEqual({ ref: 'main', inputs: { date: '', force: 'true' } });
  });

  it('sin force manda force "false" y pasa la fecha cuando la hay', async () => {
    const { fetch, calls } = fakeFetch([new Response(null, { status: 204 })]);
    await dispatchEpisode({ token: TOKEN, repo: REPO, fetch }, { date: '2026-12-21' });
    expect(JSON.parse(String(calls[0].init.body)).inputs).toEqual({ date: '2026-12-21', force: 'false' });
  });

  it('rechaza un repo o una fecha con forma rara antes de llamar a GitHub', async () => {
    const { fetch, calls } = fakeFetch([]);
    await expect(dispatchEpisode({ token: TOKEN, repo: 'otro/../x', fetch }, {})).rejects.toThrow(DispatchError);
    await expect(dispatchEpisode({ token: TOKEN, repo: REPO, fetch }, { date: '21/12/2026' })).rejects.toThrow(
      DispatchError,
    );
    expect(calls).toHaveLength(0);
  });

  it.each([401, 403, 404, 422, 500])('con %i tira DispatchError con ese estado y sin el token', async (status) => {
    const { fetch } = fakeFetch([Response.json({ message: `Bad credentials ${TOKEN}` }, { status })]);
    const err = await dispatchEpisode({ token: TOKEN, repo: REPO, fetch }, {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DispatchError);
    expect((err as DispatchError).status).toBe(status);
    expect(String((err as Error).message)).not.toContain(TOKEN);
  });
});

describe('episodeRunInProgress', () => {
  it('mira las corridas en cola y en curso del workflow del episodio', async () => {
    const { fetch, calls } = fakeFetch([runs(0), runs(0)]);
    expect(await episodeRunInProgress({ token: TOKEN, repo: REPO, fetch })).toBe(false);
    const urls = calls.map((c) => c.url);
    expect(urls).toContain(
      `https://api.github.com/repos/${REPO}/actions/workflows/${EPISODE_WORKFLOW}/runs?status=queued&per_page=1`,
    );
    expect(urls).toContain(
      `https://api.github.com/repos/${REPO}/actions/workflows/${EPISODE_WORKFLOW}/runs?status=in_progress&per_page=1`,
    );
  });

  it('con una corrida en curso devuelve true', async () => {
    const { fetch } = fakeFetch([runs(0), runs(1)]);
    expect(await episodeRunInProgress({ token: TOKEN, repo: REPO, fetch })).toBe(true);
  });

  it('si GitHub falla tira DispatchError sin el token', async () => {
    const { fetch } = fakeFetch([new Response('nope', { status: 401 }), new Response('nope', { status: 401 })]);
    const err = await episodeRunInProgress({ token: TOKEN, repo: REPO, fetch }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DispatchError);
    expect(String((err as Error).message)).not.toContain(TOKEN);
  });
});

describe('POST /api/fede/episode', () => {
  const SECRET = 'test-secret';
  const PIN = '4321';
  const realFetch = globalThis.fetch;
  let route: typeof import('@/app/api/fede/episode/route');

  beforeEach(async () => {
    process.env.COOKIE_SECRET = SECRET;
    process.env.ADMIN_PIN = PIN;
    process.env.GITHUB_TOKEN = TOKEN;
    process.env.GITHUB_REPO = REPO;
    route = await import('@/app/api/fede/episode/route');
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function request(body: unknown, admin = true) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (admin) headers.cookie = `${ADMIN_COOKIE}=${await adminCookieValue(SECRET, PIN, Date.now())}`;
    return new NextRequest('http://localhost/api/fede/episode', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  }

  it('sin la sesión de admin responde 401 y no llama a GitHub', async () => {
    const { fetch, calls } = fakeFetch([]);
    globalThis.fetch = fetch;
    const res = await route.POST(await request({}, false));
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('con un cuerpo inválido responde 400', async () => {
    const { fetch, calls } = fakeFetch([]);
    globalThis.fetch = fetch;
    const res = await route.POST(await request({ force: 'si', extra: 1 }));
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('si ya hay un episodio generándose responde 409 y no dispara otro', async () => {
    const { fetch, calls } = fakeFetch([runs(1), runs(0)]);
    globalThis.fetch = fetch;
    const res = await route.POST(await request({}));
    expect(res.status).toBe(409);
    expect(calls.some((c) => c.url.endsWith('/dispatches'))).toBe(false);
  });

  it('dispara el workflow con force y responde 202', async () => {
    const { fetch, calls } = fakeFetch([runs(0), runs(0), new Response(null, { status: 204 })]);
    globalThis.fetch = fetch;
    const res = await route.POST(await request({ force: true }));
    expect(res.status).toBe(202);
    const dispatch = calls.find((c) => c.url.endsWith('/dispatches'));
    expect(JSON.parse(String(dispatch?.init.body)).inputs.force).toBe('true');
  });

  it('si GitHub rechaza el pedido responde 502 sin el token', async () => {
    const { fetch } = fakeFetch([runs(0), runs(0), Response.json({ message: 'Not Found' }, { status: 404 })]);
    globalThis.fetch = fetch;
    const res = await route.POST(await request({}));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(TOKEN);
  });
});

describe('.github/workflows/episode.yml', () => {
  const yml = readFileSync(join(__dirname, '..', '.github', 'workflows', EPISODE_WORKFLOW), 'utf8');
  const onBlock = yml.slice(yml.indexOf('\non:'), yml.indexOf('\nconcurrency:'));

  it('arranca a mano o por horario: 22:07 de Buenos Aires, la noche anterior a cada episodio', () => {
    expect(onBlock).toContain('workflow_dispatch:');
    expect(onBlock.match(/cron: .*/g)).toEqual(["cron: '7 1 * * 1,3,5'"]);
    expect(onBlock).not.toMatch(/\b(push|pull_request|workflow_run|repository_dispatch):/);
  });

  it('el horario no corre nada hasta que EPISODE_AUTO vale on; a mano corre siempre', () => {
    expect(yml).toMatch(/\n {4}if: github\.event_name != 'schedule' \|\| vars\.EPISODE_AUTO == 'on'\n/);
  });

  it('por horario le avisa al script, que toma la fecha de esa noche aunque GitHub se atrase', () => {
    expect(yml).toContain('if [ "$GITHUB_EVENT_NAME" = "schedule" ]; then args+=(--scheduled); fi');
  });

  it('corre de a uno sin cortar el que está corriendo', () => {
    expect(yml).toMatch(/\nconcurrency:\n\s+group: episode\n\s+cancel-in-progress: false\n/);
  });

  it('las expresiones ${{ }} solo aparecen como variables de env, nunca dentro de un run', () => {
    const lines = yml.split('\n').filter((line) => line.includes('${{'));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/^\s+[A-Z][A-Z0-9_]*: \$\{\{ (inputs|secrets)\.[A-Za-z_]+ \}\}$/);
  });

  it('tiene permisos de solo lectura y un tope de tiempo', () => {
    expect(yml).toMatch(/\npermissions:\n\s+contents: read\n/);
    expect(yml).toMatch(/timeout-minutes: \d+/);
  });
});
