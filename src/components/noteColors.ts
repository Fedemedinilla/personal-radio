import type { NoteColor } from '@/lib/types';

// Clases literales para que Tailwind las encuentre al compilar.
export const NOTE_STYLES: Record<NoteColor, { card: string; dot: string; label: string }> = {
  butter: { card: 'bg-butter border-t-butter-edge', dot: 'bg-butter-edge', label: 'Amarillo' },
  blush: { card: 'bg-blush border-t-blush-edge', dot: 'bg-blush-edge', label: 'Rosa' },
  sage: { card: 'bg-sage border-t-sage-edge', dot: 'bg-sage-edge', label: 'Verde' },
  sky: { card: 'bg-sky border-t-sky-edge', dot: 'bg-sky-edge', label: 'Celeste' },
  lavender: { card: 'bg-lavender border-t-lavender-edge', dot: 'bg-lavender-edge', label: 'Lila' },
};
