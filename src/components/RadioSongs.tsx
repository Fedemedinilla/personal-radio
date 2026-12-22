'use client';

import { useEffect, useRef, useState } from 'react';
import { nextTrack, pauseOthers, previousTrack, songDurationLabel } from '@/lib/playlist';
import type { SongView } from '@/lib/types';
import { IconPauseBars, IconPlay } from './icons';

// «Tus canciones» (radio-8): la playlist que Federico sube desde /fede. Un solo <audio>, como el
// del episodio, para que iOS la siga con la pantalla bloqueada (Media Session). Al terminar una,
// pasa a la siguiente. Si no hay canciones, la sección no aparece.
const ARTWORK = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

async function fetchSongs(): Promise<SongView[]> {
  const res = await fetch('/api/songs', { cache: 'no-store' });
  if (!res.ok) throw new Error('No se pudieron traer las canciones');
  return ((await res.json()) as { songs: SongView[] }).songs;
}

type Playable = SongView & { audio_url: string };

export function RadioSongs() {
  const [songs, setSongs] = useState<Playable[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  // Si cambia la canción mientras suena, la nueva arranca sola.
  const autoplay = useRef(false);

  useEffect(() => {
    let alive = true;
    fetchSongs().then(
      (list) => alive && setSongs(list.filter((s): s is Playable => s.audio_url !== null)),
      // Sin canciones o sin red, la sección no aparece: el episodio sigue andando.
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const current = songs[index];

  useEffect(() => {
    const a = audioRef.current;
    if (!a || !autoplay.current) return;
    autoplay.current = false;
    void a.play().catch(() => setPlaying(false));
  }, [index]);

  const go = (next: number) => {
    autoplay.current = playing || autoplay.current;
    setIndex(next);
  };

  const playAt = (i: number) => {
    if (i === index) {
      const a = audioRef.current;
      if (a?.paused) void a.play().catch(() => setPlaying(false));
      else a?.pause();
      return;
    }
    autoplay.current = true;
    setIndex(i);
  };

  const onEnded = () => {
    const next = nextTrack(index, songs.length);
    setPlaying(false);
    if (next !== null) {
      autoplay.current = true;
      setIndex(next);
    }
  };

  const back = () => {
    const a = audioRef.current;
    const prev = previousTrack(index, a?.currentTime ?? 0);
    if (prev.restart && a) a.currentTime = 0;
    else go(prev.index);
  };

  // La pantalla bloqueada sigue a la canción que suena. Se toma al dar play, porque el episodio
  // también la usa.
  const claimMediaSession = (song: Playable) => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({ title: song.title, artist: 'Tus canciones', album: 'Radio', artwork: ARTWORK });
    const a = audioRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => void a?.play()],
      ['pause', () => a?.pause()],
      ['nexttrack', () => {
        const next = nextTrack(index, songs.length);
        if (next !== null) go(next);
      }],
      ['previoustrack', back],
      ['seekbackward', null],
      ['seekforward', null],
      ['seekto', (d) => a && d.seekTime !== undefined && (a.currentTime = d.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Algún navegador no conoce la acción: sigue con las demás.
      }
    }
  };

  if (!current) return null;

  return (
    <section aria-labelledby="tus-canciones" className="flex flex-col gap-3 rounded-2xl border-t-8 border-t-sage-edge bg-sage px-4 py-5">
      <h2 id="tus-canciones" className="font-serif text-2xl font-semibold">
        Tus canciones
      </h2>
      <audio
        ref={audioRef}
        src={current.audio_url}
        preload="metadata"
        onPlay={(e) => {
          pauseOthers(e.currentTarget);
          claimMediaSession(current);
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onEnded={onEnded}
      />
      {current.note && <p className="text-muted">{current.note}</p>}
      <ol className="flex flex-col gap-1">
        {songs.map((s, i) => {
          const active = i === index;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => playAt(i)}
                aria-current={active ? 'true' : undefined}
                className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${active ? 'bg-paper/80' : 'active:bg-paper/60'}`}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-leaf text-paper" aria-hidden>
                  {active && playing ? <IconPauseBars size={18} /> : <IconPlay size={18} />}
                </span>
                <span className={`min-w-0 flex-1 truncate ${active ? 'font-semibold' : ''}`}>
                  {/* El nombre del botón incluye lo que se ve, como pide WCAG 2.5.3. */}
                  <span className="sr-only">{active && playing ? 'Pausar ' : 'Escuchar '}</span>
                  {s.title}
                </span>
                <span className="text-[13px] text-muted tabular-nums">{songDurationLabel(s.duration_sec)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
