// Manda el aviso de la mañana a quien lo pidió (SPEC D2 y D9). Lo corre GitHub Actions.
//   npx tsx scripts/send-morning-push.ts [--test]
// --test manda un aviso de prueba, aunque hoy no haya episodio. Le llega a todos los que lo activaron.
// Lee NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
// y VAPID_SUBJECT del entorno. El log no lleva nada personal: los logs de un repo público se ven.
import { createClient } from '@supabase/supabase-js';
import { sendNotification } from 'web-push';
import { sendMorningPush } from '@/lib/morning-push';

/** Si el teléfono está apagado, el aviso espera hasta la tarde y después se pierde. */
const TTL_SEC = 10 * 60 * 60;
const TIMEOUT_MS = 20_000;

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--test')) throw new Error('Argumento desconocido: solo existe --test');
  const vapidDetails = {
    subject: env('VAPID_SUBJECT'),
    publicKey: env('NEXT_PUBLIC_VAPID_PUBLIC_KEY'),
    privateKey: env('VAPID_PRIVATE_KEY'),
  };
  // Apple rechaza cualquier otra cosa.
  if (!/^mailto:[^\s<>@]+@[^\s<>@]+$/.test(vapidDetails.subject)) throw new Error('VAPID_SUBJECT tiene que ser mailto: y un mail, sin espacios');
  const db = createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await sendMorningPush(
    {
      db,
      send: (subscription, payload) => sendNotification(subscription, payload, { vapidDetails, TTL: TTL_SEC, timeout: TIMEOUT_MS }),
      now: () => new Date(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      log: (line) => console.log(line),
    },
    { test: args.includes('--test') },
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : 'error desconocido');
  process.exitCode = 1;
});
