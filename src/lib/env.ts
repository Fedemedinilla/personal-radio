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
