'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { showsMiniPlayer } from '@/lib/player';
import { tabForPath } from '@/lib/tabs';
import { IconClose, IconPauseBars, IconPlay } from './icons';
import { PlayerError } from './PlayerError';
import { usePlayer, usePlayerState } from './PlayerProvider';

/** Fuera de Radio, lo que suena: pausar o seguir, volver a Radio y, en pausa, cerrarla. */
export function MiniPlayer() {
  const player = usePlayer();
  const visible = usePlayerState(showsMiniPlayer);
  const track = usePlayerState((s) => s.track);
  const status = usePlayerState((s) => s.status);
  const onRadio = tabForPath(usePathname())?.id === 'radio';

  if (!visible || !track || onRadio) return null;
  const playing = status === 'playing';

  return (
    <section aria-label="Lo que estás escuchando" className="mini-player border-t border-ink/10 bg-fern text-ink">
      <div className="mx-auto flex min-h-14 max-w-md items-center gap-2 px-3 py-1">
        <button
          type="button"
          onClick={player.toggle}
          aria-label={playing ? 'Pausar' : 'Seguir escuchando'}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-leaf text-paper active:bg-leaf-deep"
        >
          {playing ? <IconPauseBars size={22} /> : <IconPlay size={22} />}
        </button>
        <Link href="/radio" className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-xl px-2">
          <span className="sr-only">Volver a Radio: </span>
          <span className="truncate font-semibold">{track.title}</span>
          <span className="truncate text-[13px] text-leaf-deep">{track.artist}</span>
        </Link>
        {!playing && (
          <button
            type="button"
            onClick={player.dismiss}
            aria-label="Cerrar el reproductor"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-leaf-deep active:bg-paper/60"
          >
            <IconClose size={22} />
          </button>
        )}
      </div>
      {status === 'error' && (
        <div className="mx-auto max-w-md bg-paper px-4 py-2">
          <PlayerError />
        </div>
      )}
    </section>
  );
}
