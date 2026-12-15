import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PIN_MAX_ATTEMPTS } from './auth';

/** Tope global por hora: aunque cambien de IP, no se puede barrer el PIN de 4 dígitos. */
export const GLOBAL_MAX_ATTEMPTS = 20;
const GLOBAL_KEY = 'global';

/**
 * Registra un intento en pin_attempts (SPEC D6) y dice si entra en el límite:
 * 5 por hora y por IP, y 20 por hora en total.
 */
export async function registerAttempt(db: SupabaseClient, ipHash: string, scope: 'pin' | 'access'): Promise<boolean> {
  const perIp = await rpcAttempt(db, ipHash, PIN_MAX_ATTEMPTS);
  if (!perIp) return false;
  return rpcAttempt(db, `${GLOBAL_KEY}:${scope}`, GLOBAL_MAX_ATTEMPTS);
}

export async function clearAttempts(db: SupabaseClient, ipHash: string): Promise<void> {
  const { error } = await db.rpc('clear_pin_attempts', { p_ip_hash: ipHash });
  if (error) throw error;
}

async function rpcAttempt(db: SupabaseClient, key: string, max: number): Promise<boolean> {
  const { data, error } = await db.rpc('register_pin_attempt', {
    p_ip_hash: key,
    p_max: max,
    p_window: '1 hour',
  });
  if (error) throw error;
  return data === true;
}
