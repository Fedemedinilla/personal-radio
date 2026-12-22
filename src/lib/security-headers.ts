// Cabeceras de seguridad de todas las respuestas. Las manda next.config.ts.

export interface Header {
  key: string;
  value: string;
}

// Comodín a propósito: headers() queda fijo en el build. Si dependiera de NEXT_PUBLIC_SUPABASE_URL y
// faltara al compilar, el audio y la subida se cortarían sin aviso.
const SUPABASE = 'https://*.supabase.co';

/**
 * La política de contenido. Sin nonce: Next no lo admite con cacheComponents y las páginas son
 * estáticas. Por eso 'unsafe-inline', que cubre los scripts en línea de Next y el del tema. No sumar
 * un hash ni un nonce: el navegador pasaría a ignorar 'unsafe-inline' y la app no arrancaría.
 */
function contentSecurityPolicy(dev: boolean): string {
  return [
    "default-src 'self'",
    // React usa eval en desarrollo, nunca en producción.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // blob: es la duración del MP3 que se lee en /fede antes de subirlo.
    `media-src 'self' blob: ${SUPABASE}`,
    // El PUT firmado a Storage. ws: es la recarga en caliente: el Safari viejo no la cuenta en 'self'.
    `connect-src 'self' ${SUPABASE}${dev ? ' ws:' : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Sin upgrade-insecure-requests: todo es https y en Safari rompería http://localhost.
  ].join('; ');
}

export function securityHeaders(dev: boolean): Header[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(dev) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    // El plan de voz (docs/plan-voz.md) necesita microphone=(self) en su paso voz-0,
    // y su host en connect-src.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    // Sin Strict-Transport-Security: lo pone Vercel.
  ];
}
