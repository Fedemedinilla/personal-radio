import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, ACCESS_MAX_AGE_SEC, accessCookieValue, clientIp, cookieOptions, hashIp, isValidAccessKey } from '@/lib/auth';
import { serverEnv } from '@/lib/env';
import { registerAttempt } from '@/lib/limits';
import { handleError, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { z } from 'zod';

// Plan B del link: en la app instalada no hay barra de direcciones, así que
// la pantalla sin acceso deja pegar el link o el código. Los fallos tienen el mismo límite que el PIN.

const bodySchema = z.object({ key: z.string().trim().min(1).max(2048) }).strict();

function extractKey(raw: string): string {
  try {
    return new URL(raw).searchParams.get('key') ?? raw;
  } catch {
    return raw;
  }
}

export async function POST(request: NextRequest) {
  try {
    const secret = serverEnv('COOKIE_SECRET');
    const token = serverEnv('APP_ACCESS_TOKEN');
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return jsonError(400, 'Pegá el link completo o el código');

    // Primero la clave: el que trae el link correcto entra sin tocar la base, aunque otros hayan
    // llenado el cupo. No debilita nada: el token no se adivina y /?key= tampoco tiene límite.
    if (!(await isValidAccessKey(secret, token, extractKey(body.data.key)))) {
      const ipHash = await hashIp(secret, clientIp(request.headers), 'access');
      if (!(await registerAttempt(supabaseAdmin(), ipHash, 'access'))) {
        return jsonError(429, 'Demasiados intentos. Probá más tarde.');
      }
      return jsonError(401, 'Ese link no es válido');
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(ACCESS_COOKIE, await accessCookieValue(secret, token), cookieOptions(ACCESS_MAX_AGE_SEC));
    return response;
  } catch (err) {
    return handleError(err);
  }
}
