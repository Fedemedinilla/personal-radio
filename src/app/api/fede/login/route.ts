import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_COOKIE, ADMIN_MAX_AGE_SEC, adminCookieValue, clientIp, cookieOptions, hashIp, isValidPin } from '@/lib/auth';
import { serverEnv } from '@/lib/env';
import { clearAttempts, registerAttempt } from '@/lib/limits';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { pinSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const secret = serverEnv('COOKIE_SECRET');
    const pin = serverEnv('ADMIN_PIN');
    // Sin el link de invitación no se prueba el PIN ni se gasta el cupo global de intentos.
    if (!(await hasAccess(request))) {
      return jsonError(401, 'Abrí primero el link de invitación en este navegador y después poné el PIN.');
    }
    const body = pinSchema.safeParse(await readJson(request));
    if (!body.success) return jsonError(400, 'El PIN son 4 números');

    const db = supabaseAdmin();
    const ipHash = await hashIp(secret, clientIp(request.headers), 'pin');
    // El intento se cuenta antes de mirar el PIN: así el límite vale también para el que acierta.
    if (!(await registerAttempt(db, ipHash, 'pin'))) {
      return jsonError(429, 'Demasiados intentos. Probá más tarde.');
    }
    if (!(await isValidPin(secret, pin, body.data.pin))) {
      return jsonError(401, 'PIN incorrecto');
    }

    await clearAttempts(db, ipHash);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE, await adminCookieValue(secret, pin, Date.now()), {
      ...cookieOptions(ADMIN_MAX_AGE_SEC),
      sameSite: 'strict',
    });
    return response;
  } catch (err) {
    return handleError(err);
  }
}


/** Cierra la sesión de /fede. Otro sitio no puede llamarla: DELETE pide preflight y acá no hay CORS. */
export function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, '', { ...cookieOptions(0), sameSite: 'strict' });
  return response;
}
