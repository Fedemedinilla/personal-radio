// SPEC D11: las animaciones se apagan con «Reducir movimiento», siempre.
// El CSS ya las limita a prefers-reduced-motion: no-preference; esto es para
// las que arranca JavaScript, como la hoja que cae al marcar una nota.

type MatchMedia = (query: string) => { matches: boolean };

export function prefersMotion(matchMedia: MatchMedia | undefined): boolean {
  if (!matchMedia) return false;
  return !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
