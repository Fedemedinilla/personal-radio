'use client';

import { isSameTrack, trackKey, type Track } from '@/lib/player';
import { nextTrack, previousTrack } from '@/lib/playlist';
import { IconPauseBars, IconPlay, IconTrack } from './icons';
import { PlayerError } from './PlayerError';
import { usePlayer, usePlayerState } from './PlayerProvider';
import { SeekBar } from './SeekBar';

/** Los mandos de «Tus canciones»: posición, anterior, play y siguiente. Quedan a la vista al recorrer la lista. */
export function SongControls({ songs, song }: { songs: readonly Track[]; song: Track }) {
  const player = usePlayer();
  const current = usePlayerState((s) => isSameTrack(s.track, song));
  const status = usePlayerState((s) => (isSameTrack(s.track, song) ? s.status : 'idle'));
  // Si suena el episodio, la canción muestra dónde quedó.
  const time = usePlayerState((s) => (isSameTrack(s.track, song) ? s.time : (s.resumeAt[trackKey(song)] ?? 0)));
  const loadedDuration = usePlayerState((s) => (isSameTrack(s.track, song) ? s.duration : 0));

  const playing = status === 'playing';
  const index = songs.findIndex((s) => s.id === song.id);
  const next = nextTrack(index, songs.length);
  const seekTo = (seconds: number) => (current ? player.seekTo(seconds) : player.setResumePoint(song, seconds));
  // Tocar siguiente o anterior siempre hace sonar, igual que tocar la canción en la lista.
  const play = (i: number) => player.playSong(songs, songs[i].id);
  const previous = () => {
    const prev = previousTrack(index, time);
    if (prev.restart) seekTo(0);
    else play(prev.index);
  };
  const button = 'flex size-12 items-center justify-center rounded-full text-leaf-deep active:bg-fern disabled:opacity-40';

  return (
    <div role="group" aria-label="Mandos de tus canciones" className="song-controls rounded-2xl border border-ink/10 bg-paper px-4 pt-3 pb-2">
      <p className="truncate text-center font-semibold">{song.title}</p>
      <SeekBar key={song.id} label="Posición de la canción" time={time} total={loadedDuration || song.durationSec || 0} onSeek={seekTo}>
        <div className="flex items-center gap-3">
          <button type="button" onClick={previous} aria-label="Canción anterior" className={button}>
            <IconTrack size={24} />
          </button>
          <button
            type="button"
            onClick={() => (playing ? player.pause() : play(index))}
            aria-label={playing ? 'Poner la canción en pausa' : 'Poner la canción'}
            className="flex size-14 items-center justify-center rounded-full bg-leaf text-paper active:bg-leaf-deep"
          >
            {playing ? <IconPauseBars size={26} /> : <IconPlay size={26} />}
          </button>
          <button type="button" onClick={() => next !== null && play(next)} disabled={next === null} aria-label="Canción siguiente" className={button}>
            <IconTrack forward size={24} />
          </button>
        </div>
      </SeekBar>
      {status === 'error' && <PlayerError />}
    </div>
  );
}
