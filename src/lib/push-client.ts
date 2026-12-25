// El aviso de la mañana desde el navegador (SPEC D9 y §5.1): solo si ella lo pide con un toque.

const WANTED_KEY = 'pr-push';
const TIMEOUT_MS = 15_000;

/** off: se puede pedir. on: pedido y con permiso. blocked: el teléfono lo tiene bloqueado. */
export type PushStatus = 'off' | 'on' | 'blocked';

/** En iOS esto existe solo con la app instalada: en una pestaña de Safari da false. */
export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function wanted(): boolean {
  try {
    return localStorage.getItem(WANTED_KEY) === 'on';
  } catch {
    return false;
  }
}

function setWanted(on: boolean): void {
  try {
    if (on) localStorage.setItem(WANTED_KEY, 'on');
    else localStorage.removeItem(WANTED_KEY);
  } catch {
    // Sin localStorage el aviso llega igual; la tarjeta vuelve a ofrecerlo.
  }
}

export function pushStatus(): PushStatus {
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && wanted() ? 'on' : 'off';
}

/** null si las claves todavía no están cargadas en el servidor. */
export async function fetchPushKey(): Promise<string | null> {
  const res = await fetch('/api/push', { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null;
  return ((await res.json()) as { publicKey: string | null }).publicKey;
}

async function send(method: 'POST' | 'DELETE', body: unknown): Promise<void> {
  const res = await fetch('/api/push', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`/api/push respondió ${res.status}`);
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

function sameKey(current: ArrayBuffer | null, key: Uint8Array): boolean {
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

/**
 * Deja la suscripción viva y guardada en el servidor. iOS puede darla de baja sin avisar, así que Radio
 * la repasa cada vez que se abre.
 */
export async function syncPush(publicKey: string): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  let subscription = await pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    // Cambiaron las claves: con la vieja no llega nada.
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await send('POST', subscription.toJSON());
}

/** Va directo en el toque: iOS pide el permiso solo si nada lo demora antes. */
export async function enablePush(publicKey: string): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return pushStatus();
  await syncPush(publicKey);
  setWanted(true);
  return 'on';
}

export async function disablePush(): Promise<PushStatus> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await subscription.unsubscribe();
    // Si esto falla, el próximo envío da 410 y el script borra la fila.
    await send('DELETE', { endpoint: subscription.endpoint }).catch(() => {});
  }
  setWanted(false);
  return 'off';
}
