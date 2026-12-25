'use client';

import { useEffect, useState } from 'react';
import { disablePush, enablePush, fetchPushKey, pushStatus, pushSupported, syncPush, type PushStatus } from '@/lib/push-client';

type State = { publicKey: string; status: PushStatus };

/**
 * El aviso de la mañana, al pie de Radio. Se pide y se apaga con un toque (SPEC D9). Si el teléfono no
 * puede recibir avisos o faltan las claves en el servidor, no aparece.
 */
export function MorningPush() {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pushSupported()) return;
    let alive = true;
    fetchPushKey()
      .then(async (publicKey) => {
        if (!publicKey) return;
        const status = pushStatus();
        if (alive) setState({ publicKey, status });
        if (status === 'on') await syncPush(publicKey);
      })
      .catch(() => {
        // Sin conexión no se ofrece, o se repasa la próxima vez.
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!state) return null;

  const run = (action: () => Promise<PushStatus>) => {
    setBusy(true);
    setFailed(false);
    action()
      .then(
        (status) => setState({ ...state, status }),
        () => setFailed(true),
      )
      .finally(() => setBusy(false));
  };

  return (
    <section aria-labelledby="push-title" className="flex flex-col items-start gap-2 rounded-2xl bg-paper/80 px-4 py-4">
      <h2 id="push-title" className="font-semibold">
        Aviso de la mañana
      </h2>
      <p className="text-muted" role="status">
        {state.status === 'on' && 'Activado. Te llega a la mañana, los días que hay episodio.'}
        {state.status === 'off' && 'Si querés, el teléfono te avisa a la mañana cuando hay episodio nuevo.'}
        {state.status === 'blocked' && 'Los avisos están bloqueados. Se cambian en Ajustes, Notificaciones, Tu radio.'}
      </p>
      {state.status === 'off' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => enablePush(state.publicKey))}
          className="min-h-11 rounded-full bg-leaf px-5 font-semibold text-paper disabled:opacity-40"
        >
          Activar avisos
        </button>
      )}
      {state.status === 'on' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(disablePush)}
          className="min-h-11 rounded-full border border-leaf px-5 font-semibold text-leaf-deep disabled:opacity-40"
        >
          Desactivar avisos
        </button>
      )}
      {failed && (
        <p role="alert" className="text-danger">
          No se pudo cambiar. Fijate si tenés conexión y probá de nuevo.
        </p>
      )}
    </section>
  );
}
