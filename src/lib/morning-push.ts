import type { SupabaseClient } from '@supabase/supabase-js';
import { localDate } from './episode-date';
import { deletePushSubscription } from './push-subscriptions';
import type { PushSubscriptionInput } from './types';

// El aviso de la mañana (SPEC D2 y D9): sale solo si el episodio de hoy existe. El log es público:
// lleva códigos y cantidades, nunca direcciones de envío, títulos ni la respuesta del servicio.

/** Lo que lee public/sw.js. */
export interface PushMessage {
  title: string;
  body: string;
  tag: string;
}

export interface MorningPushDeps {
  db: SupabaseClient;
  /** Manda uno. Si el servicio lo rechaza, tira un error con statusCode. */
  send(subscription: PushSubscriptionInput, payload: string): Promise<unknown>;
  now(): Date;
  sleep(ms: number): Promise<void>;
  log(line: string): void;
}

const RETRY_WAITS_MS = [5_000, 30_000];

interface Failure {
  statusCode?: unknown;
  code?: unknown;
}

const statusOf = (err: unknown) => {
  const { statusCode } = (err ?? {}) as Failure;
  return typeof statusCode === 'number' ? statusCode : null;
};
const codeOf = (err: unknown) => {
  const { code } = (err ?? {}) as Failure;
  return String(statusOf(err) ?? (typeof code === 'string' && /^\w{1,40}$/.test(code) ? code : 'sin código'));
};

/** Se dio de baja o venció: no vuelve a andar. */
const isGone = (err: unknown) => [404, 410].includes(statusOf(err) ?? 0);
/** Sin respuesta, con límite de pedidos o caído: puede andar en un rato. */
const canRetry = (err: unknown) => {
  const status = statusOf(err);
  return status === null || status === 429 || status >= 500;
};

async function sendWithRetry(deps: MorningPushDeps, subscription: PushSubscriptionInput, payload: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await deps.send(subscription, payload);
      return;
    } catch (err) {
      if (attempt >= RETRY_WAITS_MS.length || !canRetry(err)) throw err;
      await deps.sleep(RETRY_WAITS_MS[attempt]);
    }
  }
}

async function messageFor(deps: MorningPushDeps, today: string, test: boolean): Promise<PushMessage | null> {
  if (test) return { title: 'Tu radio', body: 'Prueba: así llega el aviso de la mañana.', tag: 'prueba' };
  const { data, error } = await deps.db.from('episodes').select('title').eq('publish_date', today).maybeSingle();
  if (error) throw new Error(`No se pudo leer el episodio (${codeOf(error)})`);
  if (!data) return null;
  return { title: 'Ya está tu episodio de hoy', body: (data as { title: string }).title, tag: `episodio-${today}` };
}

export async function sendMorningPush(deps: MorningPushDeps, opts: { test?: boolean } = {}): Promise<{ sent: number; gone: number }> {
  const today = localDate(deps.now());
  deps.log(`[1/3] Buscando el episodio del ${today}...`);
  const message = await messageFor(deps, today, opts.test ?? false);
  if (!message) {
    deps.log('Hoy no hay episodio: no se manda nada.');
    return { sent: 0, gone: 0 };
  }

  deps.log('[2/3] Buscando quién pidió el aviso...');
  const { data, error } = await deps.db.from('push_subscriptions').select('subscription');
  if (error) throw new Error(`No se pudieron leer las suscripciones (${codeOf(error)})`);
  const subscriptions = (data as { subscription: PushSubscriptionInput }[]).map((row) => row.subscription);
  if (subscriptions.length === 0) {
    deps.log('Nadie pidió el aviso: no se manda nada.');
    return { sent: 0, gone: 0 };
  }

  deps.log('[3/3] Mandando el aviso...');
  const payload = JSON.stringify(message);
  const results = await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendWithRetry(deps, subscription, payload);
        return 'sent';
      } catch (err) {
        if (!isGone(err)) {
          deps.log(`  un envío falló (${codeOf(err)})`);
          return 'failed';
        }
        await deletePushSubscription(deps.db, subscription.endpoint).catch((e: unknown) =>
          deps.log(`  una suscripción vencida no se pudo borrar (${codeOf(e)})`),
        );
        return 'gone';
      }
    }),
  );
  const count = (kind: string) => results.filter((r) => r === kind).length;
  deps.log(`Enviados: ${count('sent')}. Vencidos: ${count('gone')}. Fallidos: ${count('failed')}.`);
  if (count('failed') > 0) throw new Error('No se pudieron mandar todos los avisos');
  return { sent: count('sent'), gone: count('gone') };
}
