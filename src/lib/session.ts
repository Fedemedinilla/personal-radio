import 'server-only';
import type { NextRequest } from 'next/server';
import { ACCESS_COOKIE, ADMIN_COOKIE, isValidAccessCookie, isValidAdminCookie } from './auth';
import { serverEnv } from './env';

// Las rutas de la API revisan la cookie otra vez, aunque el proxy ya la haya mirado.

export function hasAccess(request: NextRequest): Promise<boolean> {
  return isValidAccessCookie(
    serverEnv('COOKIE_SECRET'),
    serverEnv('APP_ACCESS_TOKEN'),
    request.cookies.get(ACCESS_COOKIE)?.value,
  );
}

export function isAdmin(request: NextRequest): Promise<boolean> {
  return isValidAdminCookie(
    serverEnv('COOKIE_SECRET'),
    serverEnv('ADMIN_PIN'),
    request.cookies.get(ADMIN_COOKIE)?.value,
    Date.now(),
  );
}

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** POST y PATCH piden JSON: un formulario de otro sitio no puede mandarlo sin preflight. */
export async function readJson(request: NextRequest): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new BadRequest('Se espera application/json');
  }
  try {
    return await request.json();
  } catch {
    throw new BadRequest('JSON inválido');
  }
}

export class BadRequest extends Error {}

export function handleError(err: unknown): Response {
  if (err instanceof BadRequest) return jsonError(400, err.message);
  const message = err instanceof Error ? err.message : (err as { message?: unknown } | null)?.message;
  console.error('[api]', typeof message === 'string' ? message : 'error desconocido');
  return jsonError(500, 'Algo falló del lado del servidor');
}
