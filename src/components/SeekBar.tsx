'use client';

import { useState, type PointerEvent, type ReactNode } from 'react';
import { formatTime, seekTimeAt } from '@/lib/radio';

/** Diámetro del círculo: su centro va de punta a punta del recorrido sin salirse. */
const THUMB_PX = 16;

interface SeekBarProps {
  label: string;
  time: number;
  total: number;
  onSeek: (seconds: number) => void;
  /** Lo que va entre los dos tiempos, debajo de la barra. */
  children?: ReactNode;
}

/**
 * La barra de posición, con lo que va y lo que dura. El dedo la maneja el contenedor: en iOS un range
 * solo se mueve si se agarra justo el círculo. El range de adentro queda para el teclado y VoiceOver.
 */
export function SeekBar({ label, time, total, onSeek, children }: SeekBarProps) {
  // Mientras arrastra se mueve solo la barra. El audio salta una vez, al soltar.
  const [dragged, setDragged] = useState<number | null>(null);
  const max = total || 1;
  const shown = Math.min(dragged ?? time, max);
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    return seekTimeAt(e.clientX - left - THUMB_PX / 2, width - THUMB_PX, total);
  };

  return (
    <div>
      <div
        // pan-y: un gesto vertical sigue siendo scroll, y llega como pointercancel.
        className="relative flex h-11 cursor-pointer touch-pan-y items-center rounded-full select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-leaf-deep"
        onPointerDown={(e) => {
          if (total <= 0 || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragged(at(e));
        }}
        onPointerMove={(e) => {
          if (dragged !== null && e.isPrimary) setDragged(at(e));
        }}
        onPointerUp={(e) => {
          if (dragged === null || !e.isPrimary) return;
          setDragged(null);
          onSeek(at(e));
        }}
        onPointerCancel={() => setDragged(null)}
      >
        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={shown}
          onChange={(e) => onSeek(Number(e.currentTarget.value))}
          aria-label={label}
          aria-valuetext={`${formatTime(shown)} de ${formatTime(total)}`}
          className="pointer-events-none absolute inset-0 size-full opacity-0"
        />
        <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-leaf/25">
          <div className="h-full bg-leaf" style={{ width: `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${shown / max})` }} />
        </div>
        <div
          aria-hidden
          className="absolute rounded-full bg-leaf"
          style={{ width: THUMB_PX, height: THUMB_PX, left: `calc((100% - ${THUMB_PX}px) * ${shown / max})` }}
        />
      </div>
      <div className="flex items-center justify-between text-[13px] text-muted tabular-nums">
        <span className="min-w-9">{formatTime(shown)}</span>
        {children}
        <span className="min-w-9 text-right">{formatTime(total)}</span>
      </div>
    </div>
  );
}
