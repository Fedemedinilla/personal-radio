'use client';

import { useEffect, useState } from 'react';
import type { InboxNote } from '@/lib/types';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; notes: InboxNote[] };

function when(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(iso));
}

/** Buzón «Para Fede»: lo que ella le mandó desde el tablero. */
export function FedeInbox() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    fetch('/api/fede/inbox', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ notes: InboxNote[] }>) : Promise.reject(new Error())))
      .then(
        ({ notes }) => active && setState({ kind: 'ready', notes }),
        () => active && setState({ kind: 'error' }),
      );
    return () => {
      active = false;
    };
  }, []);

  return (
    <section aria-labelledby="inbox-title" className="flex flex-col gap-3">
      <h2 id="inbox-title" className="font-serif text-2xl font-semibold">
        Para vos
      </h2>
      {state.kind === 'loading' && <p className="text-muted">Cargando el buzón…</p>}
      {state.kind === 'error' && <p className="text-muted">No pude traer el buzón. Recargá la página.</p>}
      {state.kind === 'ready' && state.notes.length === 0 && (
        <p className="text-muted">Todavía no te mandó nada.</p>
      )}
      {state.kind === 'ready' && state.notes.length > 0 && (
        <ul className="flex flex-col gap-3">
          {state.notes.map((n) => (
            <li key={n.id} className="rise rounded-2xl border-t-8 border-t-sage-edge bg-sage p-4">
              <p className="whitespace-pre-wrap break-words leading-relaxed">{n.content}</p>
              <p className="mt-2 text-sm text-muted">{when(n.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
