import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE_SEC,
  ACCESS_TOKEN_MIN_LENGTH,
  ADMIN_COOKIE,
  COOKIE_SECRET_MIN_LENGTH,
  accessCookieValue,
  cookieOptions,
  isValidAccessCookie,
  isValidAccessKey,
  isValidAdminCookie,
} from '@/lib/auth';

// Puerta de entrada (SPEC D6). Las rutas de la API vuelven a revisar la cookie.

const PUBLIC_PATHS = new Set(['/sin-acceso', '/api/access', '/api/fede/login', '/fede/ingresar']);

export async function proxy(request: NextRequest) {
  const secret = process.env.COOKIE_SECRET ?? '';
  const accessToken = process.env.APP_ACCESS_TOKEN ?? '';
  const pin = process.env.ADMIN_PIN ?? '';
  if (
    secret.length < COOKIE_SECRET_MIN_LENGTH ||
    accessToken.length < ACCESS_TOKEN_MIN_LENGTH ||
    !/^\d{4}$/.test(pin)
  ) {
    // No dice cuál falta: esta respuesta la ve cualquiera.
    return new NextResponse('Falta configurar el servidor', { status: 503 });
  }

  const url = request.nextUrl;

  // 1. Link de invitación: se guarda la cookie y el token sale de la dirección enseguida.
  const key = url.searchParams.get('key');
  if (key !== null) {
    const clean = url.clone();
    clean.searchParams.delete('key');
    // Una ruta que empieza con dos barras, sin el origen adelante, es otro sitio.
    clean.pathname = clean.pathname.replace(/[\\/]{2,}/g, '/');
    const response = NextResponse.redirect(clean, 303);
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'no-store');
    if (await isValidAccessKey(secret, accessToken, key)) {
      response.cookies.set(ACCESS_COOKIE, await accessCookieValue(secret, accessToken), cookieOptions(ACCESS_MAX_AGE_SEC));
    }
    return response;
  }

  const path = url.pathname;
  if (PUBLIC_PATHS.has(path)) return NextResponse.next();

  // 2. /fede y su API: sesión de admin por PIN.
  if (path === '/fede' || path.startsWith('/fede/') || path.startsWith('/api/fede/')) {
    const admin = await isValidAdminCookie(secret, pin, request.cookies.get(ADMIN_COOKIE)?.value, Date.now());
    if (admin) return NextResponse.next();
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'Sin acceso' }, { status: 401 });
    return NextResponse.rewrite(new URL('/fede/ingresar', request.url));
  }

  // 3. Todo lo demás: la cookie del link.
  const access = await isValidAccessCookie(secret, accessToken, request.cookies.get(ACCESS_COOKIE)?.value);
  if (access) return NextResponse.next();
  if (path.startsWith('/api/')) return NextResponse.json({ error: 'Sin acceso' }, { status: 401 });
  return NextResponse.rewrite(new URL('/sin-acceso', request.url));
}

export const config = {
  matcher: [
    // Afuera: archivos estáticos, íconos, el manifest (iOS los pide sin cookie) y el service worker.
    '/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|apple-touch-icon.png|robots.txt|sw.js$).*)',
  ],
};
