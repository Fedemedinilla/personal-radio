import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { DispatchError, dispatchEpisode, episodeRunInProgress } from '@/lib/episode-dispatch';
import { serverEnv } from '@/lib/env';
import { BadRequest, handleError, isAdmin, jsonError, readJson } from '@/lib/session';

// «Generar episodio ahora»: dispara el workflow del episodio. Sin fecha, el script arma el
// próximo día de episodio. El workflow corre de a uno (concurrency); el 409 evita encolar otro.
const Body = z.strictObject({ force: z.boolean().optional() });

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Cuerpo inválido');
    const cfg = { token: serverEnv('GITHUB_TOKEN'), repo: serverEnv('GITHUB_REPO') };
    if (await episodeRunInProgress(cfg)) return jsonError(409, 'Ya se está generando un episodio');
    await dispatchEpisode(cfg, { force: parsed.data.force ?? false });
    return Response.json({ status: 'queued' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof DispatchError) {
      console.error('[api] dispatch del episodio:', err.message);
      return jsonError(502, 'GitHub no aceptó el pedido');
    }
    return handleError(err);
  }
}
