'use client';

import { useEffect, useLayoutEffect } from 'react';
import { isSameTrack, trackKey, type Track } from '@/lib/player';
import { formatTime, SEEK_STEP_SEC } from '@/lib/radio';
import { IconPauseBars, IconPlay, IconSkip } from './icons';
import { PlayerError } from './PlayerError';
import { usePlayer, usePlayerState } from './PlayerProvider';

/** El reproductor del episodio (SPEC §5.1): los mandos y la posición. El <audio> está en PlayerProvider. */
export function RadioPlayer({ track }: { track: Track }) {
  const player = usePlayer();
  const current = usePlayerState((s) => isSameTrack(s.track, track));
  const status = usePlayerState((s) => (isSameTrack(s.track, track) ? s.status : 'idle'));
  // Si suena una canción, el episodio muestra dónde quedó.
  const time = usePlayerState((s) => (isSameTrack(s.track, track) ? s.time : (s.resumeAt[trackKey(track)] ?? 0)));
  const loadedDuration = usePlayerState((s) => (isSameTrack(s.track, track) ? s.duration : 0));
  const rate = usePlayerState((s) => s.rate);

  // Lo deja cargado antes del play: así se ve la duración y la pantalla bloqueada ya tiene el título.
  useEffect(() => {
    player.cueEpisode(track);
  }, [player, track]);
  // Antes de pintar, así la barrita no aparece un instante. Next limpia esto al salir de Radio.
  useLayoutEffect(() => {
    player.setOnScreen('episode', [track.id]);
    return () => player.setOnScreen('episode', []);
  }, [player, track.id]);

  const playing = status === 'playing';
  const total = loadedDuration || track.durationSec || 0;
  const seekTo = (seconds: number) => (current ? player.seekTo(seconds) : player.setResumePoint(track, seconds));
  const button = 'flex size-12 items-center justify-center rounded-full text-leaf-deep active:bg-fern';

  return (
    <div className="flex flex-col gap-3">
      <input
        type="range"
        min={0}
        max={total || 1}
        step={1}
        value={Math.min(time, total || 1)}
        onChange={(e) => seekTo(Number(e.currentTarget.value))}
        aria-label="Posición del episodio"
        aria-valuetext={`${formatTime(time)} de ${formatTime(total)}`}
        className="h-11 w-full cursor-pointer accent-leaf"
      />
      <div className="flex justify-between text-[13px] text-muted tabular-nums">
        <span>{formatTime(time)}</span>
        <span>{formatTime(total)}</span>
      </div>
      <div className="flex items-center justify-between">
        <button type="button" onClick={player.cycleRate} aria-label={`Velocidad: ${rate}x`} className="min-h-11 min-w-14 rounded-full bg-fern px-3 font-semibold text-leaf-deep">
          {`${rate}x`}
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => seekTo(time - SEEK_STEP_SEC)} aria-label="Atrasar 15 segundos" className={button}>
            <IconSkip size={26} />
          </button>
          <button
            type="button"
            onClick={() => (playing ? player.pause() : player.playEpisode(track))}
            aria-label={playing ? 'Pausar' : 'Reproducir'}
            className="flex size-16 items-center justify-center rounded-full bg-leaf text-paper active:bg-leaf-deep"
          >
            {playing ? <IconPauseBars size={28} /> : <IconPlay size={28} />}
          </button>
          <button type="button" onClick={() => seekTo(time + SEEK_STEP_SEC)} aria-label="Adelantar 15 segundos" className={button}>
            <IconSkip forward size={26} />
          </button>
        </div>
        <span className="min-w-14" aria-hidden />
      </div>
      {status === 'error' && <PlayerError />}
    </div>
  );
}
