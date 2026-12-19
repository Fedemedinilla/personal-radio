// Dispara el workflow del episodio por la API REST de GitHub (workflow_dispatch).
// El token es fine-grained, solo de este repo y solo actions:write; vive en Vercel.
// Ningún mensaje de error lleva el token ni el cuerpo que devuelve GitHub.

export const EPISODE_WORKFLOW = 'episode.yml';
export const DISPATCH_REF = 'main';
const API = 'https://api.github.com';
const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface DispatchConfig {
  readonly token: string;
  readonly repo: string;
  readonly fetch?: typeof fetch;
}

export interface DispatchInputs {
  readonly date?: string;
  readonly force?: boolean;
}

export class DispatchError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DispatchError';
  }
}

function workflowUrl(repo: string, suffix: string): string {
  if (!REPO_RE.test(repo) || repo.includes('..')) throw new DispatchError(0, 'GITHUB_REPO no tiene la forma dueño/repo');
  return `${API}/repos/${repo}/actions/workflows/${EPISODE_WORKFLOW}/${suffix}`;
}

function headers(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export async function dispatchEpisode(cfg: DispatchConfig, inputs: DispatchInputs): Promise<void> {
  if (inputs.date !== undefined && !DATE_RE.test(inputs.date)) {
    throw new DispatchError(0, 'La fecha tiene que ser YYYY-MM-DD');
  }
  const url = workflowUrl(cfg.repo, 'dispatches');
  const res = await (cfg.fetch ?? fetch)(url, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: DISPATCH_REF,
      inputs: { date: inputs.date ?? '', force: inputs.force ? 'true' : 'false' },
    }),
  });
  if (res.status !== 204) throw new DispatchError(res.status, `GitHub no aceptó el pedido (HTTP ${res.status})`);
}

/** true si el workflow del episodio tiene una corrida en cola o en curso. */
export async function episodeRunInProgress(cfg: DispatchConfig): Promise<boolean> {
  const doFetch = cfg.fetch ?? fetch;
  const counts = await Promise.all(
    (['queued', 'in_progress'] as const).map(async (status) => {
      const res = await doFetch(workflowUrl(cfg.repo, `runs?status=${status}&per_page=1`), {
        headers: headers(cfg.token),
      });
      if (!res.ok) throw new DispatchError(res.status, `GitHub no devolvió las corridas (HTTP ${res.status})`);
      const body = (await res.json()) as { total_count?: unknown };
      return typeof body.total_count === 'number' ? body.total_count : 0;
    }),
  );
  return counts.some((n) => n > 0);
}
