'use client';

import { useEffect, useRef, useState } from 'react';
import { pauseOthers } from '@/lib/playlist';
import { clampSeek, episodeDateLabel, formatTime, nextSpeed, SEEK_STEP_SEC } from '@/lib/radio';
import type { EpisodeView } from '@/lib/types';
import { IconPauseBars, IconPlay, IconSkip } from './icons';

// El reproductor (SPEC §5.1): un <audio> de verdad, no Web Audio, para que iOS muestre el título y
// los controles en la pantalla bloqueada con Media Session.
type Playable = EpisodeView & { audio_url: string };

const ARTWORK = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

export function RadioPlayer({ episode }: { episode: Playable }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(episode.duration_sec ?? 0);
  const [rate, setRate] = useState(1);

  const seekBy = (delta: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = clampSeek(a.currentTime, delta, a.duration);
    setTime(a.currentTime);
  };

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  const changeRate = () => {
    const next = nextSpeed(rate);
    if (audioRef.current) audioRef.current.playbackRate = next;
    setRate(next);
  };

  // Media Session: título, «Radio» y los controles de la pantalla bloqueada. Se vuelve a tomar en
  // cada play, porque «Tus canciones» también la usa.
  const [claims, setClaims] = useState(0);
  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({ title: episode.title, artist: 'Radio', album: episodeDateLabel(episode.publish_date), artwork: ARTWORK });
    const a = audioRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => void a?.play()],
      ['pause', () => a?.pause()],
      ['seekbackward', (d) => a && (a.currentTime = clampSeek(a.currentTime, -(d.seekOffset ?? SEEK_STEP_SEC), a.duration))],
      ['seekforward', (d) => a && (a.currentTime = clampSeek(a.currentTime, d.seekOffset ?? SEEK_STEP_SEC, a.duration))],
      ['seekto', (d) => a && d.seekTime !== undefined && (a.currentTime = d.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Algún navegador no conoce la acción: sigue con las demás.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // idem
        }
      }
    };
  }, [episode.title, episode.publish_date, claims]);

  const total = duration > 0 ? duration : 0;
  const button = 'flex size-12 items-center justify-center rounded-full text-leaf-deep active:bg-fern';

  return (
    <div className="flex flex-col gap-3">
      <audio
        ref={audioRef}
        src={episode.audio_url}
        preload="metadata"
        onPlay={(e) => {
          pauseOthers(e.currentTarget);
          setClaims((n) => n + 1);
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
      />
      <input
        type="range"
        min={0}
        max={total || 1}
        step={1}
        value={Math.min(time, total || 1)}
        onChange={(e) => {
          const a = audioRef.current;
          const t = Number(e.currentTarget.value);
          if (a) a.currentTime = t;
          setTime(t);
        }}
        aria-label="Posición del episodio"
        aria-valuetext={`${formatTime(time)} de ${formatTime(total)}`}
        className="h-11 w-full cursor-pointer accent-leaf"
      />
      <div className="flex justify-between text-[13px] text-muted tabular-nums">
        <span>{formatTime(time)}</span>
        <span>{formatTime(total)}</span>
      </div>
      <div className="flex items-center justify-between">
        <button type="button" onClick={changeRate} aria-label={`Velocidad: ${rate}x`} className="min-h-11 min-w-14 rounded-full bg-fern px-3 font-semibold text-leaf-deep">
          {`${rate}x`}
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => seekBy(-SEEK_STEP_SEC)} aria-label="Atrasar 15 segundos" className={button}>
            <IconSkip size={26} />
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? 'Pausar' : 'Reproducir'}
            className="flex size-16 items-center justify-center rounded-full bg-leaf text-paper active:bg-leaf-deep"
          >
            {playing ? <IconPauseBars size={28} /> : <IconPlay size={28} />}
          </button>
          <button type="button" onClick={() => seekBy(SEEK_STEP_SEC)} aria-label="Adelantar 15 segundos" className={button}>
            <IconSkip forward size={26} />
          </button>
        </div>
        <span className="min-w-14" aria-hidden />
      </div>
    </div>
  );
}
