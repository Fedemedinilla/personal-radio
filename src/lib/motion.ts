// SPEC D11: las animaciones se apagan con «Reducir movimiento», siempre.
// El CSS ya las limita a prefers-reduced-motion: no-preference; esto es para
// las que arranca JavaScript, como la hoja que cae al marcar una nota.

type MatchMedia = (query: string) => { matches: boolean };

export function prefersMotion(matchMedia: MatchMedia | undefined): boolean {
  if (!matchMedia) return false;
  return !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** La curva de --ease-calm (globals.css), para lo que se anima desde acá. */
const EASE_CALM = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
const FADE_MS = 160;
const GLIDE_MS = 420;

const motionOn = () => prefersMotion(window.matchMedia?.bind(window));

/**
 * Desvanece algo que está por irse y avisa cuándo sacarlo. Nunca deja colgada la acción: si la animación
 * no avanza (la app quedó en segundo plano), sigue igual por tiempo.
 */
export async function fadeOut(el: HTMLElement | null): Promise<void> {
  if (!el || !motionOn()) return;
  const animation = el.animate([{ opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
  await Promise.race([
    animation.finished.catch(() => {}),
    new Promise((resolve) => window.setTimeout(resolve, FADE_MS + 40)),
  ]);
  // Si al final no se fue, vuelve a verse.
  window.setTimeout(() => animation.cancel(), 100);
}

/** Dónde está cada elemento. offsetTop y offsetLeft no cambian con el scroll ni con otra animación en curso. */
export type Layout = Map<HTMLElement, { left: number; top: number }>;

export function layoutOf(elements: Iterable<HTMLElement>): Layout {
  return new Map(Array.from(elements, (el) => [el, { left: el.offsetLeft, top: el.offsetTop }]));
}

/** Desliza cada elemento desde donde estaba hasta su lugar nuevo. */
export function glide(before: Layout): void {
  if (!motionOn()) return;
  for (const [el, { left, top }] of before) {
    if (!el.isConnected) continue;
    const dx = left - el.offsetLeft;
    const dy = top - el.offsetTop;
    if (dx === 0 && dy === 0) continue;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: GLIDE_MS, easing: EASE_CALM });
  }
}
