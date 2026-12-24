'use client';

import { useCallback, useRef, useSyncExternalStore } from 'react';
import { fadeOut } from '@/lib/motion';
import { shouldShowWelcome } from '@/lib/welcome';
import { IconAddSquare, IconShare, IconSprout } from './icons';
import { FernFrond } from './illustrations';

// Bienvenida (SPEC §5.1): tres pasos para agregar la app a la pantalla de
// inicio. Solo en Safari de iOS sin instalar. Los avisos no se piden acá:
// llegan con Web Push (etapa 5) y solo después de un toque en «Activar avisos».

const DISMISSED = 'pr-welcome-dismissed';
const EVENT = 'pr-welcome-change';

type NavigatorIOS = Navigator & { standalone?: boolean };

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

function visible(): boolean {
  let dismissed = false;
  try {
    dismissed = window.localStorage.getItem(DISMISSED) === '1';
  } catch {
    // Sin localStorage la bienvenida vuelve a aparecer: no pasa nada.
  }
  return shouldShowWelcome({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: (navigator as NavigatorIOS).standalone === true,
    displayStandalone: window.matchMedia?.('(display-mode: standalone)').matches ?? false,
    dismissed,
  });
}

const STEPS = [
  { icon: IconShare, text: 'Tocá Compartir, el cuadrado con la flecha. Está abajo o en el menú de los tres puntos.' },
  { icon: IconAddSquare, text: 'Elegí «Agregar a inicio». Si no aparece, deslizá la lista hacia arriba.' },
  { icon: IconSprout, text: 'Tocá «Agregar» y abrila desde el ícono nuevo.' },
] as const;

export function Welcome() {
  const show = useSyncExternalStore(subscribe, visible, () => false);
  const overlay = useRef<HTMLDivElement>(null);
  const close = useCallback(async () => {
    await fadeOut(overlay.current);
    try {
      window.localStorage.setItem(DISMISSED, '1');
    } catch {
      // Sin localStorage se cierra igual, hasta la próxima visita.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  if (!show) return null;

  return (
    <div ref={overlay} className="appear fixed inset-0 z-40 flex items-end bg-ink/30">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        className="sheet relative mx-auto w-full max-w-md overflow-hidden rounded-t-3xl bg-paper px-5 pt-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]"
      >
        <FernFrond className="absolute -top-4 -right-4 h-28 w-auto text-moss opacity-60" />
        <h2 id="welcome-title" className="relative pr-16 font-serif text-2xl font-semibold">
          Tu radio en la pantalla de inicio
        </h2>
        <p className="relative mt-2 text-muted">Así se abre como una app, sin la barra de Safari.</p>
        <ol className="mt-5 flex flex-col gap-4">
          {STEPS.map(({ icon: Icon, text }, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-fern text-leaf-deep">
                <Icon size={22} />
              </span>
              <p className="pt-2 leading-snug">
                <span className="sr-only">Paso {i + 1}: </span>
                {text}
              </p>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={close}
          autoFocus
          className="mt-6 min-h-12 w-full rounded-full bg-leaf font-semibold text-paper hover:bg-leaf-deep"
        >
          Entendido
        </button>
      </section>
    </div>
  );
}
