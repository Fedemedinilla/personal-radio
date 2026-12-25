import 'server-only';

// Variables del servidor. Se leen al usarlas, no al importar, para que el build
// no necesite claves (las reales viven solo en Vercel y en GitHub Secrets).

type ServerVar =
  | 'NEXT_PUBLIC_SUPABASE_URL'
  | 'SUPABASE_SERVICE_ROLE_KEY'
  | 'APP_ACCESS_TOKEN'
  | 'ADMIN_PIN'
  | 'COOKIE_SECRET'
  | 'GITHUB_TOKEN'
  | 'GITHUB_REPO';

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`Falta la variable de entorno ${name}`);
  }
}

export function serverEnv(name: ServerVar): string {
  const value = process.env[name];
  if (!value) throw new MissingEnvError(name);
  return value;
}

/** Lo que todavía puede no estar cargado, sin que la app falle por eso. */
export function optionalServerEnv(name: 'NEXT_PUBLIC_VAPID_PUBLIC_KEY'): string | null {
  // Con corchetes: escrita con punto, Next la deja fija en el build.
  return process.env[name]?.trim() || null;
}
