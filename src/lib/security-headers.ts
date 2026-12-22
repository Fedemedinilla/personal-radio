// Cabeceras de seguridad de todas las respuestas. Las manda next.config.ts.

export interface Header {
  key: string;
  value: string;
}

export function securityHeaders(): Header[] {
  return [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    // El plan de voz (docs/plan-voz.md) necesita microphone=(self) en su paso voz-0.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    // Sin Strict-Transport-Security: lo pone Vercel.
  ];
}
