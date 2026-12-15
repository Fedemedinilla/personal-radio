import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from './env';

let client: SupabaseClient | null = null;

/** Cliente con la service role. Solo del lado del servidor: las tablas no tienen políticas para anon. */
export function supabaseAdmin(): SupabaseClient {
  client ??= createClient(serverEnv('NEXT_PUBLIC_SUPABASE_URL'), serverEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
