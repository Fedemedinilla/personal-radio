'use client';

import { useCallback, useEffect, useState } from 'react';
import { episodeDateLabel } from '@/lib/radio';
import { summaryBlocks } from '@/lib/summary';
import type { EpisodeView } from '@/lib/types';
import { IconRadio } from './icons';
import { FernFrond, SeedSprout } from './illustrations';
import { LeafLight } from './LeafLight';
import { RadioPlayer } from './RadioPlayer';
import { RadioSongs } from './RadioSongs';

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; episodes: EpisodeView[] };

async function fetchEpisodes(): Promise<EpisodeView[]> {
  const res = await fetch('/api/episodes', { cache: 'no-store' });
  if (res.status === 401) {
    window.location.reload();
    throw new Error('Sin acceso');
  }
  if (!res.ok) throw new Error('No se pudieron traer los episodios');
  return ((await res.json()) as { episodes: EpisodeView[] }).episodes;
}

function Summary({ md }: { md: string }) {
  const blocks = summaryBlocks(md);
  if (blocks.length === 0) return null;
  return (
    <details className="rounded-2xl bg-paper/80 px-4 py-3">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-leaf-deep">Ver resumen escrito</summary>
      <div className="flex flex-col gap-2 pt-2">
        {blocks.map((b, i) =>
          b.kind === 'p' ? (
            <p key={i}>{b.text}</p>
          ) : (
            <ul key={i} className="list-disc pl-5">
              {b.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          ),
        )}
      </div>
    </details>
  );
}

export function RadioScreen() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [selected, setSelected] = useState(0);

  const refresh = useCallback(() => {
    setLoad({ state: 'loading' });
    fetchEpisodes().then(
      (episodes) => {
        setSelected(0);
        setLoad({ state: 'ready', episodes });
      },
      () => setLoad({ state: 'error' }),
    );
  }, []);

  useEffect(() => {
    let alive = true;
    fetchEpisodes().then(
      (episodes) => alive && setLoad({ state: 'ready', episodes }),
      () => alive && setLoad({ state: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, []);

  const episodes = load.state === 'ready' ? load.episodes : [];
  const current = episodes[selected];

  return (
    <main className="safe-area with-tabs relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6">
      <LeafLight />
      <header className="relative pt-2">
        <FernFrond className="absolute -top-5 right-0 h-24 w-auto text-moss opacity-70" />
        <h1 className="relative flex items-center gap-2 font-serif text-3xl font-semibold tracking-tight">
          <IconRadio size={28} className="text-leaf" />
          Radio
        </h1>
      </header>

      {load.state === 'loading' && (
        <div className="flex flex-col items-center gap-2 py-10 text-muted" role="status">
          <SeedSprout growing className="size-16 text-moss" />
          <span>Cargando el episodio…</span>
        </div>
      )}

      {load.state === 'error' && (
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-sky px-4 py-8 text-center">
          <h2 className="font-semibold">No pudimos traer los episodios</h2>
          <p className="text-muted">Fijate si tenés conexión y probá de nuevo.</p>
          <button type="button" onClick={refresh} className="min-h-11 rounded-full bg-leaf px-5 font-semibold text-paper">
            Reintentar
          </button>
        </section>
      )}

      {load.state === 'ready' && !current && (
        <section className="flex flex-col items-center gap-3 rounded-2xl border-t-8 border-t-sky-edge bg-sky px-4 py-8 text-center">
          <SeedSprout className="size-20 text-moss" />
          <h2 className="font-semibold">Todavía no hay episodios</h2>
          <p className="text-muted">Salen los lunes, miércoles y viernes. Cuando esté el primero, lo vas a escuchar acá.</p>
        </section>
      )}

      {current && (
        <>
          <p className="font-serif text-[28px] leading-tight font-semibold text-balance">{current.daily_phrase}</p>
          <section className="flex flex-col gap-4 rounded-2xl border-t-8 border-t-sky-edge bg-sky px-4 py-5">
            <div>
              <p className="text-[13px] text-muted">{episodeDateLabel(current.publish_date)}</p>
              <h2 className="text-lg font-semibold">{current.title}</h2>
            </div>
            {current.audio_url ? (
              <RadioPlayer key={current.id} episode={{ ...current, audio_url: current.audio_url }} />
            ) : (
              <p className="text-muted">Este episodio salió solo escrito.</p>
            )}
          </section>
          <Summary md={current.summary_md} />
        </>
      )}

      <RadioSongs />

      {episodes.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Episodios anteriores</h2>
          <ul className="flex flex-col gap-2">
            {episodes.map((e, i) =>
              i === selected ? null : (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(i);
                      window.scrollTo({ top: 0 });
                    }}
                    className="flex min-h-11 w-full flex-col rounded-2xl bg-paper/80 px-4 py-2 text-left active:bg-fern"
                  >
                    <span className="text-[13px] text-muted">{episodeDateLabel(e.publish_date)}</span>
                    <span className="font-semibold">{e.title}</span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
    </main>
  );
}
