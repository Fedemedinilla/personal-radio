// Ilustraciones botánicas propias en SVG (SPEC §6, etapa 4). Son decorativas:
// aria-hidden y sin eventos, así no estorban al lector de pantalla ni al toque.
// Las clases sway, sprout-stem y sprout-leaf animan solo sin «Reducir movimiento».

/** Tallo del helecho: curva cuadrática de la base a la punta. */
const STEM = { from: [60, 196], ctrl: [36, 104], to: [86, 10] } as const;
export const FROND_VIEWBOX = [0, 0, 120, 200] as const;

type Leaflet = {
  x: number;
  y: number;
  angle: number;
  length: number;
  side: -1 | 1;
};

function bezier(t: number): { x: number; y: number; angle: number } {
  const [x0, y0] = STEM.from;
  const [x1, y1] = STEM.ctrl;
  const [x2, y2] = STEM.to;
  const u = 1 - t;
  const x = u * u * x0 + 2 * u * t * x1 + t * t * x2;
  const y = u * u * y0 + 2 * u * t * y1 + t * t * y2;
  const dx = 2 * u * (x1 - x0) + 2 * t * (x2 - x1);
  const dy = 2 * u * (y1 - y0) + 2 * t * (y2 - y1);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Pares de hojuelas a lo largo del tallo, más chicas hacia la punta. */
export const FROND_LEAFLETS: Leaflet[] = Array.from({ length: 8 }, (_, i) => {
  const t = 0.2 + i * 0.1;
  const p = bezier(t);
  const length = 30 - i * 2.8;
  return ([-1, 1] as const).map((side) => ({
    x: round(p.x),
    y: round(p.y),
    angle: round(p.angle + side * 62),
    length: round(length),
    side,
  }));
}).flat();

function leafletPath(length: number): string {
  const w = round(length * 0.26);
  return `M0 0Q${round(length / 2)} ${-w} ${length} 0Q${round(length / 2)} ${w} 0 0z`;
}

const STEM_PATH = `M${STEM.from.join(' ')}Q${STEM.ctrl.join(' ')} ${STEM.to.join(' ')}`;

/** Fronda de helecho que se mece despacio. Toma el color de currentColor. */
export function FernFrond({
  className = '',
  sway = true,
  late = false,
}: {
  className?: string;
  sway?: boolean;
  /** Desfasa el vaivén, para que dos frondas juntas no se muevan a la par. */
  late?: boolean;
}) {
  return (
    <svg viewBox={FROND_VIEWBOX.join(' ')} aria-hidden focusable={false} className={`pointer-events-none ${className}`}>
      <g className={sway ? `sway${late ? ' sway-late' : ''}` : undefined}>
        <path d={STEM_PATH} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
        {FROND_LEAFLETS.map((l) => (
          <path
            key={`${l.y}-${l.side}`}
            d={leafletPath(l.length)}
            transform={`translate(${l.x} ${l.y}) rotate(${l.angle})`}
            fill="currentColor"
            fillOpacity={0.85 - (l.side === 1 ? 0.15 : 0)}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * Semilla con su brote. Con `growing` el brote crece en bucle (mientras carga);
 * sin eso queda quieto, para los estados vacíos.
 */
export function SeedSprout({ growing = false, className = '' }: { growing?: boolean; className?: string }) {
  const stem = growing ? 'sprout-stem' : undefined;
  const leaf = growing ? 'sprout-leaf' : undefined;
  return (
    <svg viewBox="0 0 48 48" aria-hidden focusable={false} className={`pointer-events-none ${className}`}>
      <path d="M8 41h32" stroke="currentColor" strokeOpacity={0.35} strokeWidth={2} strokeLinecap="round" />
      <ellipse cx="24" cy="40" rx="5" ry="3.2" className="fill-leaf-deep" />
      <path
        d="M24 38V22"
        className={stem}
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
      />
      <path
        d="M24 26c0-6-4-9-11-9 0 6 4 9 11 9z"
        className={leaf}
        fill="currentColor"
        style={{ transformBox: 'fill-box', transformOrigin: '100% 100%' }}
      />
      <path
        d="M24 23c0-5.5 3.6-9 10-9 0 6-4 9-10 9z"
        className={leaf}
        fill="currentColor"
        fillOpacity={0.8}
        style={{
          transformBox: 'fill-box',
          transformOrigin: '0% 100%',
          animationDelay: growing ? '0.15s' : undefined,
        }}
      />
    </svg>
  );
}
