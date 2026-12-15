import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PIN_MAX_ATTEMPTS } from './auth';

/** Topes globales: aunque roten IPs, no se puede barrer un PIN de 4 dígitos (10.000 combinaciones). */
export const GLOBAL_MAX_PER_HOUR = 20;
export const GLOBAL_MAX_PER_DAY = 40;

/**
 * Registra un intento en pin_attempts (SPEC D6) y dice si entra en el límite:
 * 5 por hora y por IP, 20 por hora en total y 40 por día en total.
 */
export async function registerAttempt(db: SupabaseClient, ipHash: string, scope: 'pin' | 'access'): Promise<boolean> {
  if (!(await rpcAttempt(db, ipHash, PIN_MAX_ATTEMPTS, '1 hour'))) return false;
  if (!(await rpcAttempt(db, `global:${scope}`, GLOBAL_MAX_PER_HOUR, '1 hour'))) {
    console.warn(`[limits] tope global por hora alcanzado (${scope})`);
    return false;
  }
  if (!(await rpcAttempt(db, `global-day:${scope}`, GLOBAL_MAX_PER_DAY, '1 day'))) {
    console.warn(`[limits] tope global por día alcanzado (${scope})`);
    return false;
  }
  return true;
}

export async function clearAttempts(db: SupabaseClient, ipHash: string): Promise<void> {
  const { error } = await db.rpc('clear_pin_attempts', { p_ip_hash: ipHash });
  if (error) throw error;
}

async function rpcAttempt(db: SupabaseClient, key: string, max: number, window: string): Promise<boolean> {
  const { data, error } = await db.rpc('register_pin_attempt', { p_ip_hash: key, p_max: max, p_window: window });
  if (error) throw error;
  return data === true;
}
