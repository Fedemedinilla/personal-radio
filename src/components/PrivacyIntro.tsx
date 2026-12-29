'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { fadeOut } from '@/lib/motion';
import { FernFrond } from './illustrations';

// Lo primero que se ve al abrir la app (SPEC D12). Cada frase tiene que ser cierta con el código como
// está: si cambia lo que pasa con las notas, cambia este texto y sube SEEN para que se vuelva a ver.
const SEEN = 'pr-privacy-seen-1';
const EVENT = 'pr-privacy-change';

let seenHere = false;

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

function visible(): boolean {
  if (seenHere) return false;
  try {
    return window.localStorage.getItem(SEEN) !== '1';
  } catch {
    return true;
  }
}

const POINTS = [
  'Se cifran en tu teléfono antes de guardarse. Lo que sale de acá es ilegible sin tu clave.',
  'La clave la tenés solo vos. Ni Fede ni nadie puede leer lo que se guarda.',
  'La radio no las usa, y no se mandan a ninguna inteligencia artificial.',
] as const;

export function PrivacyIntro() {
  const show = useSyncExternalStore(subscribe, visible, () => false);
  const screen = useRef<HTMLDivElement>(null);
  const start = useCallback(async () => {
    await fadeOut(screen.current);
    seenHere = true;
    try {
      window.localStorage.setItem(SEEN, '1');
    } catch {
      // Sin localStorage el mensaje vuelve a aparecer la próxima vez.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  // El foco va al mensaje y no al botón: en una pantalla chica, enfocar el botón la abre ya desplazada.
  useEffect(() => {
    if (show) screen.current?.focus({ preventScroll: true });
  }, [show]);

  if (!show) return null;

  return (
    <div
      ref={screen}
      role="dialog"
      tabIndex={-1}
      aria-modal="true"
      aria-labelledby="privacy-title"
      className="appear fixed inset-0 z-50 overflow-y-auto bg-paper outline-none"
    >
      <div className="safe-area relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5">
        <FernFrond className="absolute -top-2 right-0 h-28 w-auto text-moss opacity-60" />
        <h1 id="privacy-title" className="relative pt-8 pr-20 font-serif text-3xl font-semibold tracking-tight">
          Tus notas son solo tuyas
        </h1>
        <ul className="flex flex-col gap-4">
          {POINTS.map((text) => (
            <li key={text} className="rounded-2xl bg-fern p-4 leading-relaxed text-leaf-deep">
              {text}
            </li>
          ))}
        </ul>
        <p>Si perdés la clave, nadie puede recuperar tus notas. La app te la muestra antes de la primera.</p>
        <p className="text-sm text-muted">
          Desde afuera se puede ver cuántas notas hay y cuándo las creaste, pero no qué dicen. La app la hizo y la
          mantiene Fede.
        </p>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void start()}
          className="min-h-12 w-full rounded-full bg-leaf font-semibold text-paper hover:bg-leaf-deep"
        >
          Empezar
        </button>
      </div>
    </div>
  );
}
