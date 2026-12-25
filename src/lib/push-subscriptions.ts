import type { SupabaseClient } from '@supabase/supabase-js';
import type { PushSubscriptionInput } from './types';

// Los teléfonos que pidieron el aviso de la mañana. Una fila por dirección de envío.

/** Alcanza para los teléfonos de los dos. Las que vencen las borra el envío de la mañana. */
export const PUSH_SUBSCRIPTIONS_MAX = 10;

/**
 * La app la manda de nuevo cada vez que se abre Radio: si ya estaba, se actualiza. Devuelve false si es
 * nueva y no entra en el tope.
 */
export async function savePushSubscription(db: SupabaseClient, subscription: PushSubscriptionInput): Promise<boolean> {
  const others = await db.from('push_subscriptions').select('endpoint').neq('endpoint', subscription.endpoint).limit(PUSH_SUBSCRIPTIONS_MAX);
  if (others.error) throw others.error;
  if ((others.data ?? []).length >= PUSH_SUBSCRIPTIONS_MAX) return false;
  const { error } = await db
    .from('push_subscriptions')
    .upsert({ endpoint: subscription.endpoint, subscription }, { onConflict: 'endpoint' });
  if (error) throw error;
  return true;
}

export async function deletePushSubscription(db: SupabaseClient, endpoint: string): Promise<void> {
  const { error } = await db.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw error;
}
