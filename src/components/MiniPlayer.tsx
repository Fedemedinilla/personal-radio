'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { fadeOut } from '@/lib/motion';
import { showsMiniPlayer } from '@/lib/player';
import { tabForPath } from '@/lib/tabs';
import { IconClose, IconPauseBars, IconPlay } from './icons';
import { PlayerError } from './PlayerError';
import { usePlayer, usePlayerState } from './PlayerProvider';

/** Fuera de Radio, lo que suena: pausar o seguir, volver a Radio y, en pausa, cerrarla (ver showsMiniPlayer). */
export function MiniPlayer() {
  const player = usePlayer();
  const bar = useRef<HTMLElement>(null);
  const visible = usePlayerState(showsMiniPlayer);
  const track = usePlayerState((s) => s.track);
  const status = usePlayerState((s) => s.status);
  const onRadio = tabForPath(usePathname())?.id === 'radio';

  if (!visible || !track) return null;
  const playing = status === 'playing';
  const label = (
    <>
      <span className="truncate font-semibold">{track.title}</span>
      <span className="truncate text-[13px] text-leaf-deep">{track.artist}</span>
    </>
  );
  const labelStyle = 'flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-xl px-2';
  const close = async () => {
    await fadeOut(bar.current);
    // Si mientras tanto volvió a sonar, por ejemplo desde los auriculares, se queda.
    if (player.getState().status === 'playing') return;
    player.dismiss();
    // El botón desaparece: el foco pasa a la pestaña actual en vez de volver al principio de la página.
    document.querySelector<HTMLElement>('.tab-bar [aria-current="page"]')?.focus({ preventScroll: true });
  };

  return (
    <section ref={bar} aria-label="Lo que estás escuchando" className="rise mini-player border-t border-ink/10 bg-fern text-ink">
      <div className="mx-auto flex min-h-14 max-w-md items-center gap-2 px-3 py-1">
        <button
          type="button"
          onClick={player.toggle}
          aria-label={playing ? 'Pausar' : 'Seguir escuchando'}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-leaf text-paper active:bg-leaf-deep"
        >
          {playing ? <IconPauseBars size={22} /> : <IconPlay size={22} />}
        </button>
        {onRadio ? (
          <div className={labelStyle}>{label}</div>
        ) : (
          <Link href="/radio" className={labelStyle}>
            <span className="sr-only">Volver a Radio: </span>
            {label}
          </Link>
        )}
        {!playing && (
          <button
            type="button"
            onClick={close}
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
