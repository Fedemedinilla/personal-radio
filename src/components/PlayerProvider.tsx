'use client';

import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPlayer, type Player, type PlayerState } from '@/lib/player';
import { fetchTracks, NoAccessError } from '@/lib/radio-client';

const PlayerContext = createContext<Player | null>(null);

/** Sin acceso no alcanza con otro play: al recargar, el proxy la lleva a /sin-acceso, como en Radio. */
const onFail = (reason: unknown) => {
  if (reason instanceof NoAccessError) window.location.reload();
};

/**
 * El único <audio> de la app (SPEC §5.1). Vive en el layout de las pestañas, así cambiar de pestaña
 * no lo toca. Es un <audio> de verdad, no Web Audio, para que iOS lo siga con la pantalla bloqueada.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const [player] = useState(() => createPlayer({ refresh: fetchTracks, onFail }));
  const audioRef = useRef<HTMLAudioElement>(null);
  // Antes de los efectos de las vistas, que ya cargan el episodio. Al salir de las pestañas lo suelta.
  useLayoutEffect(() => (audioRef.current ? player.attach(audioRef.current) : undefined), [player]);
  return (
    <PlayerContext value={player}>
      {children}
      <audio ref={audioRef} preload="metadata" />
    </PlayerContext>
  );
}

/** Los mandos: play, pausa, siguiente, saltar, velocidad. No cambian nunca, no hacen redibujar. */
export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer va dentro de PlayerProvider');
  return player;
}

/** Una parte del estado. Redibuja solo cuando esa parte cambia: el selector no arma objetos nuevos. */
export function usePlayerState<T>(select: (state: PlayerState) => T): T {
  const player = usePlayer();
  const get = () => select(player.getState());
  return useSyncExternalStore(player.subscribe, get, get);
}
