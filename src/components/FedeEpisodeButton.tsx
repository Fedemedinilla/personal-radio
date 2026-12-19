'use client';

import { useState } from 'react';

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done'; message: string };

const MESSAGES = {
  queued: 'Listo, se está generando. En unos minutos aparece en Radio.',
  busy: 'Ya se está generando un episodio. Cuando termine, podés pedir otro.',
  failed: 'No pude pedir el episodio. Probá de nuevo en un rato.',
} as const;

/** «Generar episodio ahora»: dispara el workflow del episodio para el próximo día de episodio. */
export function FedeEpisodeButton() {
  const [force, setForce] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function generate() {
    setState({ kind: 'sending' });
    try {
      const res = await fetch('/api/fede/episode', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const message = res.status === 202 ? MESSAGES.queued : res.status === 409 ? MESSAGES.busy : MESSAGES.failed;
      setState({ kind: 'done', message });
    } catch {
      setState({ kind: 'done', message: MESSAGES.failed });
    }
  }

  return (
    <section aria-labelledby="episode-title" className="flex flex-col gap-3">
      <h2 id="episode-title" className="font-serif text-2xl font-semibold">
        Episodio
      </h2>
      <p className="text-muted">Arma el próximo episodio sin esperar la noche anterior.</p>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 self-start">
        <input
          type="checkbox"
          checked={force}
          onChange={(e) => setForce(e.target.checked)}
          className="size-5 accent-leaf"
        />
        <span>Rehacerlo aunque ya exista</span>
      </label>
      <button
        type="button"
        onClick={() => void generate()}
        disabled={state.kind === 'sending'}
        className="min-h-11 self-start rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40"
      >
        Generar episodio ahora
      </button>
      <p role="status" className="min-h-6 text-sm">
        {state.kind === 'sending' ? 'Pidiendo el episodio…' : state.kind === 'done' ? state.message : ''}
      </p>
    </section>
  );
}
