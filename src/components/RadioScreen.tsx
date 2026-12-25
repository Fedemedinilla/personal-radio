'use client';

import { useCallback, useEffect, useState } from 'react';
import { episodeDateLabel } from '@/lib/radio';
import { isEngaged } from '@/lib/player';
import { fetchEpisodes, NoAccessError, type EpisodeItem } from '@/lib/radio-client';
import { summaryBlocks } from '@/lib/summary';
import { IconRadio } from './icons';
import { FernFrond, SeedSprout } from './illustrations';
import { LeafLight } from './LeafLight';
import { MorningPush } from './MorningPush';
import { usePlayer, usePlayerState } from './PlayerProvider';
import { RadioPlayer } from './RadioPlayer';
import { RadioSongs } from './RadioSongs';

/** Con la app abierta de fondo toda la noche, al volver se busca el episodio nuevo. */
const STALE_MS = 10 * 60_000;

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; episodes: EpisodeItem[] };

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
  const player = usePlayer();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const loaded = usePlayerState((s) => (s.track?.kind === 'episode' ? s.track : null));
  // El que eligió de la lista, y el que estaba a medio escuchar al llegar a Radio: ese manda, aunque haya
  // otro más nuevo. Si cerró la barrita ya no quería seguirlo.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [followedId, setFollowedId] = useState<string | null>(null);

  const receive = useCallback(
    (episodes: EpisodeItem[]) => {
      const state = player.getState();
      setFollowedId(state.track?.kind === 'episode' && isEngaged(state) && !state.dismissed ? state.track.id : null);
      setLoad({ state: 'ready', episodes });
    },
    [player],
  );
  const failed = useCallback((err: unknown) => {
    if (err instanceof NoAccessError) window.location.reload();
    // Al volver a Radio sin conexión queda la lista que ya estaba, con sus mandos.
    setLoad((prev) => (prev.state === 'ready' ? prev : { state: 'error' }));
  }, []);

  const refresh = () => {
    setLoad({ state: 'loading' });
    fetchEpisodes().then(receive, failed);
  };

  // Next conserva la pantalla al cambiar de pestaña y vuelve a correr esto al regresar.
  useEffect(() => {
    let alive = true;
    let fetchedAt = 0;
    const update = () => {
      fetchedAt = Date.now();
      fetchEpisodes().then(
        (episodes) => alive && receive(episodes),
        (err: unknown) => alive && failed(err),
      );
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - fetchedAt > STALE_MS) update();
    };
    update();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [receive, failed]);

  const episodes = load.state === 'ready' ? load.episodes : [];
  const shown = episodes.find((e) => e.view.id === followedId) ?? episodes.find((e) => e.view.id === selectedId) ?? episodes[0];
  const current = shown?.view;
  // Si esta vez Storage no lo firmó pero ya está cargado, conserva sus mandos.
  const track = shown?.track ?? (loaded && loaded.id === current?.id ? loaded : null);

  const select = ({ view, track }: EpisodeItem) => {
    setSelectedId(view.id);
    setFollowedId(null);
    if (track) player.selectEpisode(track);
    else if (player.getState().track?.kind === 'episode') player.pause();
    window.scrollTo({ top: 0 });
  };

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
            {track ? (
              <RadioPlayer key={current.id} track={track} />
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
            {episodes.map((item) => {
              const e = item.view;
              return e.id === current?.id ? null : (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => select(item)}
                    className="flex min-h-11 w-full flex-col rounded-2xl bg-paper/80 px-4 py-2 text-left active:bg-fern"
                  >
                    <span className="text-[13px] text-muted">{episodeDateLabel(e.publish_date)}</span>
                    <span className="font-semibold">{e.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <MorningPush />
    </main>
  );
}
