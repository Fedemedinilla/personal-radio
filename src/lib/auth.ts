// Acceso por link (/) y por PIN (/fede), SPEC D6.
// Solo Web Crypto: corre igual en el proxy, en las rutas y en vitest.

export const ACCESS_COOKIE = 'pr_access';
export const ADMIN_COOKIE = 'pr_admin';
export const ACCESS_MAX_AGE_SEC = 365 * 24 * 60 * 60;
export const ADMIN_MAX_AGE_SEC = 30 * 24 * 60 * 60;
export const PIN_MAX_ATTEMPTS = 5;
/** El link no pasa por el límite de intentos: tiene que ser imposible de adivinar. */
export const ACCESS_TOKEN_MIN_LENGTH = 32;
/** Quien tiene una cookie puede probar secretos sin conexión: uno corto se encuentra con un diccionario. */
export const COOKIE_SECRET_MIN_LENGTH = 32;

const encoder = new TextEncoder();

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toBase64Url(new Uint8Array(sig));
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Comparación en tiempo constante para strings del mismo largo. */
export function safeEqual(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = ab.length ^ bb.length;
  const len = Math.max(ab.length, bb.length);
  for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

/**
 * El link de invitación se compara contra APP_ACCESS_TOKEN.
 * Dos HMAC del mismo largo evitan filtrar el largo del token por tiempo.
 */
export async function isValidAccessKey(secret: string, expected: string, given: string): Promise<boolean> {
  if (!expected || !given) return false;
  const [a, b] = await Promise.all([hmac(secret, `key:${expected}`), hmac(secret, `key:${given}`)]);
  return safeEqual(a, b);
}

/** El valor de la cookie depende del token: si se cambia APP_ACCESS_TOKEN, se cortan todas las sesiones. */
export function accessCookieValue(secret: string, accessToken: string): Promise<string> {
  return hmac(secret, `access:${accessToken}`);
}

export async function isValidAccessCookie(
  secret: string,
  accessToken: string,
  value: string | undefined,
): Promise<boolean> {
  if (!value || !accessToken) return false;
  return safeEqual(value, await accessCookieValue(secret, accessToken));
}

/** Sesión de /fede: `<vence en segundos>.<firma>`. Cambiar el PIN corta las sesiones. */
export async function adminCookieValue(secret: string, pin: string, nowMs: number): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + ADMIN_MAX_AGE_SEC;
  return `${exp}.${await hmac(secret, `admin:${exp}:${pin}`)}`;
}

export async function isValidAdminCookie(
  secret: string,
  pin: string,
  value: string | undefined,
  nowMs: number,
): Promise<boolean> {
  if (!value || !pin) return false;
  const [expRaw, sig] = value.split('.');
  if (!expRaw || !sig || !/^\d+$/.test(expRaw)) return false;
  const exp = Number(expRaw);
  if (exp * 1000 <= nowMs) return false;
  return safeEqual(sig, await hmac(secret, `admin:${exp}:${pin}`));
}

export async function isValidPin(secret: string, expected: string, given: string): Promise<boolean> {
  if (!/^\d{4}$/.test(expected) || !/^\d{4}$/.test(given)) return false;
  const [a, b] = await Promise.all([hmac(secret, `pin:${expected}`), hmac(secret, `pin:${given}`)]);
  return safeEqual(a, b);
}

/** La IP no se guarda en claro: pin_attempts lleva solo este hash. */
export function hashIp(secret: string, ip: string, scope: 'pin' | 'access'): Promise<string> {
  return hmac(secret, `ip:${scope}:${ip}`);
}

/** Vercel pone la IP real del cliente al principio de x-forwarded-for. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || headers.get('x-real-ip')?.trim() || 'unknown';
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}
