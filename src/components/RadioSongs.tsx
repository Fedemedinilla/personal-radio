'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { songDurationLabel } from '@/lib/playlist';
import { fetchSongs, type SongItem } from '@/lib/radio-client';
import { IconPauseBars, IconPlay } from './icons';
import { PlayerError } from './PlayerError';
import { usePlayer, usePlayerState } from './PlayerProvider';

// «Tus canciones» (radio-8): la playlist que Federico sube desde /fede. Suena en el mismo <audio>
// que el episodio y al terminar una pasa a la siguiente. Si no hay canciones, la sección no aparece.
export function RadioSongs() {
  const player = usePlayer();
  const [songs, setSongs] = useState<SongItem[]>([]);
  const lastSongId = usePlayerState((s) => s.lastSongId);
  const playingId = usePlayerState((s) => (s.track?.kind === 'song' && s.status === 'playing' ? s.track.id : null));
  const failedId = usePlayerState((s) => (s.track?.kind === 'song' && s.status === 'error' ? s.track.id : null));

  useEffect(() => {
    let alive = true;
    fetchSongs().then(
      (list) => {
        if (!alive) return;
        setSongs(list);
        player.updateSongs(list.map((s) => s.track));
      },
      // Sin canciones o sin red, la sección no aparece: el episodio sigue andando.
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [player]);
  // Si borraron la que suena, la lista vuelve sin ella y sus mandos pasan a la barrita.
  useLayoutEffect(() => {
    player.setOnScreen('song', songs.map((s) => s.view.id));
    return () => player.setOnScreen('song', []);
  }, [player, songs]);

  const current = songs.find((s) => s.view.id === lastSongId) ?? songs[0];
  if (!current) return null;

  return (
    <section aria-labelledby="tus-canciones" className="flex flex-col gap-3 rounded-2xl border-t-8 border-t-sage-edge bg-sage px-4 py-5">
      <h2 id="tus-canciones" className="font-serif text-2xl font-semibold">
        Tus canciones
      </h2>
      {current.view.note && <p className="text-muted">{current.view.note}</p>}
      <ol className="flex flex-col gap-1">
        {songs.map(({ view: s }) => {
          const active = s.id === current.view.id;
          const playing = s.id === playingId;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  if (playing) player.pause();
                  else player.playSong(songs.map((item) => item.track), s.id);
                }}
                aria-current={active ? 'true' : undefined}
                className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${active ? 'bg-paper/80' : 'active:bg-paper/60'}`}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-leaf text-paper" aria-hidden>
                  {playing ? <IconPauseBars size={18} /> : <IconPlay size={18} />}
                </span>
                <span className={`min-w-0 flex-1 truncate ${active ? 'font-semibold' : ''}`}>
                  {/* El nombre del botón incluye lo que se ve, como pide WCAG 2.5.3. */}
                  <span className="sr-only">{playing ? 'Pausar ' : 'Escuchar '}</span>
                  {s.title}
                </span>
                <span className="text-[13px] text-muted tabular-nums">{songDurationLabel(s.duration_sec)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {songs.some((s) => s.view.id === failedId) && <PlayerError />}
    </section>
  );
}
