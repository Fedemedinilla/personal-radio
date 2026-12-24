'use client';

import { useEffect, useRef, useState } from 'react';
import { SESSION_MS, breathAt, formatRemaining, type SessionMode } from '@/lib/breath';
import { prefersMotion } from '@/lib/motion';
import { IconPause } from './icons';

const MODE_LABEL: Record<SessionMode, string> = {
  full: '5 minutos',
  rescue: 'Rescate de 1 minuto',
};

const DONE_TEXT: Record<SessionMode, string> = {
  full: 'Terminaste los 5 minutos.',
  rescue: 'Terminaste el rescate de 1 minuto.',
};

const AGAIN_LABEL: Record<SessionMode, string> = {
  full: 'Repetir los 5 minutos',
  rescue: 'Repetir el rescate',
};

/** Con «Reducir movimiento» la planta queda quieta en este punto. */
const STILL_OPEN = 0.7;

export function Pause() {
  const [run, setRun] = useState<SessionMode | null>(null);
  const [finished, setFinished] = useState<SessionMode | null>(null);

  if (run) {
    return (
      <Breathing
        mode={run}
        onStop={(completed) => {
          setRun(null);
          setFinished(completed ? run : null);
        }}
      />
    );
  }

  const start = (mode: SessionMode) => {
    setFinished(null);
    setRun(mode);
  };

  return (
    <div className="appear flex flex-col gap-6">
      <header className="flex flex-col gap-2 pt-2">
        <h1 className="flex items-center gap-2 font-serif text-3xl font-semibold tracking-tight">
          <IconPause size={28} className="text-leaf" />
          Pausa
        </h1>
      </header>

      {finished ? (
        <section aria-live="polite" className="flex flex-col gap-2 rounded-2xl bg-fern p-4">
          <h2 className="font-semibold">Listo</h2>
          <p>{DONE_TEXT[finished]}</p>
        </section>
      ) : (
        <p className="leading-relaxed">
          Un suspiro cíclico: dos tomas de aire por la nariz, la segunda más corta, y una exhalación larga por la boca.
        </p>
      )}

      <p role="note" className="rounded-xl border border-moss/50 px-4 py-3 text-sm">
        Si te mareás, pará y respirá normal.
      </p>

      <div className="flex flex-col gap-3">
        {(Object.keys(SESSION_MS) as SessionMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => start(mode)}
            className={`min-h-12 rounded-full px-5 font-semibold ${
              mode === 'full' ? 'bg-leaf text-paper hover:bg-leaf-deep' : 'border border-leaf text-leaf-deep hover:bg-fern'
            }`}
          >
            {finished === mode ? AGAIN_LABEL[mode] : MODE_LABEL[mode]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Breathing({ mode, onStop }: { mode: SessionMode; onStop: (completed: boolean) => void }) {
  const total = SESSION_MS[mode];
  const [elapsed, setElapsed] = useState(0);
  const [motion] = useState(() => prefersMotion(window.matchMedia?.bind(window)));
  const stopRef = useRef(onStop);
  useEffect(() => {
    stopRef.current = onStop;
  });

  // Cuadro a cuadro con movimiento; cuatro veces por segundo si no, que alcanza para el texto.
  useEffect(() => {
    const startedAt = performance.now();
    let frame = 0;
    let timer = 0;
    const tick = () => {
      const now = performance.now() - startedAt;
      setElapsed(now);
      if (now >= total) {
        stopRef.current(true);
        return;
      }
      if (motion) frame = requestAnimationFrame(tick);
      else timer = window.setTimeout(tick, 250);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [total, motion]);

  useWakeLock();

  const b = breathAt(elapsed, total);
  const open = motion ? b.open : STILL_OPEN;

  return (
    <div className="appear flex min-h-[calc(100dvh-11rem-var(--mini-player-space,0rem))] flex-col items-center justify-between gap-6 text-center">
      <p className="pt-2 text-sm text-muted">
        {MODE_LABEL[mode]} · quedan <span className="tabular-nums">{formatRemaining(b.remainingMs)}</span>
      </p>

      <div className="flex flex-col items-center gap-8">
        <PlantRing open={open} />
        <p role="status" aria-live="polite" className="min-h-16 font-serif text-2xl font-semibold text-leaf-deep">
          {/* Con key, cada indicación nueva aparece de a poco en vez de reemplazar a la otra de golpe. */}
          <span key={b.phase.label} className="appear block">
            {b.phase.label}
          </span>
        </p>
      </div>

      <div className="flex w-full flex-col items-center gap-3">
        <p className="text-sm text-muted">Si te mareás, pará y respirá normal.</p>
        <button
          type="button"
          onClick={() => onStop(false)}
          className="min-h-12 w-full rounded-full border border-leaf font-semibold text-leaf-deep hover:bg-fern"
        >
          Terminar
        </button>
      </div>
    </div>
  );
}

const LEAVES = Array.from({ length: 8 }, (_, i) => i * 45);

/** El aro de Pausa: una planta de ocho hojas que se abre al tomar aire. */
function PlantRing({ open }: { open: number }) {
  return (
    <svg viewBox="-120 -120 240 240" aria-hidden focusable={false} className="size-64 max-w-full">
      <circle r="112" fill="none" className="stroke-fern" strokeWidth="6" />
      <circle r="112" fill="none" className="stroke-moss" strokeWidth="6" strokeDasharray="2 14" strokeLinecap="round" />
      <g style={{ transform: `rotate(${(open - 0.35) * 24}deg) scale(${0.45 + open * 0.55})` }}>
        {LEAVES.map((deg, i) => (
          <path
            key={deg}
            d="M0 -6C-20 -30 -18 -70 0 -96C18 -70 20 -30 0 -6z"
            transform={`rotate(${deg})`}
            className={i % 2 ? 'fill-moss' : 'fill-leaf'}
            fillOpacity={i % 2 ? 0.75 : 0.9}
          />
        ))}
        {LEAVES.map((deg) => (
          <path key={`v${deg}`} d="M0 -10V-84" transform={`rotate(${deg})`} className="stroke-fern" strokeWidth="2" strokeLinecap="round" />
        ))}
      </g>
      <circle r={10 + open * 6} className="fill-sun" />
    </svg>
  );
}

/** La pantalla no se apaga mientras dura la pausa (Screen Wake Lock API). */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const request = async () => {
      try {
        const next = (await navigator.wakeLock?.request('screen')) ?? null;
        if (alive) lock = next;
        else void next?.release();
      } catch {
        // Sin permiso o sin soporte: la pausa sigue igual.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, []);
}
