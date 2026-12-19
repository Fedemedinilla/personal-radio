'use client';

import { useSyncExternalStore } from 'react';
import { lightPhase, type LightPhase } from '@/lib/radio';

// Luz entre hojas (diseno-5, SPEC §6 etapa 4): la sombra suave de unas hojas sobre el papel de
// Radio. El ángulo y la intensidad siguen la hora de Buenos Aires; se mece con CSS y, con
// «Reducir movimiento», queda quieta. Decorativa: aria-hidden y sin eventos.
const PHASES: Record<LightPhase, { rotate: number; opacity: number; x: string }> = {
  morning: { rotate: -18, opacity: 0.1, x: '58%' },
  afternoon: { rotate: 4, opacity: 0.07, x: '40%' },
  dusk: { rotate: 24, opacity: 0.12, x: '18%' },
  night: { rotate: 10, opacity: 0.04, x: '40%' },
};

const LEAVES = [
  { x: 40, y: 30, r: -20, s: 1.1 },
  { x: 120, y: 10, r: 25, s: 0.9 },
  { x: 190, y: 60, r: -40, s: 1.2 },
  { x: 70, y: 110, r: 50, s: 1 },
  { x: 160, y: 140, r: -10, s: 0.8 },
  { x: 240, y: 120, r: 35, s: 1.05 },
  { x: 20, y: 180, r: -55, s: 0.95 },
  { x: 120, y: 200, r: 15, s: 1.15 },
];

// La hora cambia de fase pocas veces al día: alcanza con mirarla una vez por minuto.
function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(id);
}
const phaseNow = () => lightPhase(new Date());
const phaseOnServer = (): LightPhase => 'afternoon';

export function LeafLight() {
  const phase = useSyncExternalStore(subscribe, phaseNow, phaseOnServer);
  const p = PHASES[phase];
  return (
    <div
      aria-hidden
      data-testid="leaf-light"
      data-phase={phase}
      className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[70dvh] overflow-hidden"
      style={{ opacity: p.opacity, transition: 'opacity 2s ease' }}
    >
      <svg viewBox="0 0 280 260" className="absolute -top-10 h-[120%] w-auto text-leaf-deep blur-[6px]" style={{ left: p.x, transform: `translateX(-50%) rotate(${p.rotate}deg)` }}>
        <g className="leaf-light">
          {LEAVES.map((l, i) => (
            <path
              key={i}
              d="M0 0c14-18 40-18 54 0-14 18-40 18-54 0z"
              fill="currentColor"
              transform={`translate(${l.x} ${l.y}) rotate(${l.r}) scale(${l.s})`}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
