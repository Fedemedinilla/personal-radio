import type { PlayerState, Track } from './player';
import { SEEK_STEP_SEC } from './radio';

// La pantalla bloqueada (Media Session): título, mandos, estado y posición de la pista actual.
// Los navegadores soportan partes distintas, así que cada llamada tolera que la suya falte.

const ARTWORK = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

interface Controls {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seekBy: (delta: number) => void;
  seekTo: (seconds: number) => void;
}

const ACTIONS = ['play', 'pause', 'nexttrack', 'previoustrack', 'seekbackward', 'seekforward', 'seekto'] as const;
type Action = (typeof ACTIONS)[number];

/** El episodio lleva ±15 s y las canciones, anterior y siguiente: iOS muestra un par o el otro. */
export function actionsFor(kind: Track['kind'], player: Controls): Partial<Record<Action, MediaSessionActionHandler>> {
  const common = {
    play: () => player.play(),
    pause: () => player.pause(),
    seekto: (d: MediaSessionActionDetails) => {
      if (d.seekTime !== undefined) player.seekTo(d.seekTime);
    },
  };
  if (kind === 'song') return { ...common, nexttrack: () => player.next(), previoustrack: () => player.previous() };
  return {
    ...common,
    seekbackward: (d) => player.seekBy(-(d.seekOffset ?? SEEK_STEP_SEC)),
    seekforward: (d) => player.seekBy(d.seekOffset ?? SEEK_STEP_SEC),
  };
}

/** Lo que acepta setPositionState, o null si todavía no se sabe cuánto dura. */
export function positionStateFor(state: Pick<PlayerState, 'track' | 'time' | 'duration' | 'rate'>): MediaPositionState | null {
  const { track, time, duration, rate } = state;
  if (track === null || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time)) return null;
  return { duration, position: Math.min(Math.max(time, 0), duration), playbackRate: track.kind === 'episode' ? rate : 1 };
}

function mediaSession(): MediaSession | null {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
}

function setHandlers(session: MediaSession, handlers: Partial<Record<Action, MediaSessionActionHandler>>) {
  for (const action of ACTIONS) {
    try {
      session.setActionHandler(action, handlers[action] ?? null);
    } catch {
      // Algún navegador no conoce la acción: sigue con las demás.
    }
  }
}

/** Con null la borra: si no, quedaría la de la pista anterior. */
function setPosition(session: MediaSession, position: MediaPositionState | null) {
  try {
    session.setPositionState?.(position ?? undefined);
  } catch {
    // Sin posición, la pantalla bloqueada muestra igual el título y los mandos.
  }
}

export function showInMediaSession(track: Track, player: Controls) {
  const session = mediaSession();
  if (!session || typeof MediaMetadata === 'undefined') return;
  session.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: track.album, artwork: ARTWORK });
  setHandlers(session, actionsFor(track.kind, player));
}

export function syncMediaSession(state: PlayerState) {
  const session = mediaSession();
  if (!session) return;
  session.playbackState = state.status === 'playing' ? 'playing' : 'paused';
  setPosition(session, positionStateFor(state));
}

export function clearMediaSession() {
  const session = mediaSession();
  if (!session) return;
  session.metadata = null;
  session.playbackState = 'none';
  setPosition(session, null);
  setHandlers(session, {});
}
