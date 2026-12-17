import type { RecommendationKind } from './types';

export const KIND_LABELS: Record<RecommendationKind, string> = {
  song: 'Canción',
  book: 'Libro',
  film: 'Película',
  place: 'Lugar',
};

/** Cuándo salió por última vez en un episodio, en hora de Buenos Aires. */
export function usedLabel(iso: string | null): string {
  if (!iso) return 'Sin usar todavía';
  const day = new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(iso));
  return `Usado el ${day}`;
}
