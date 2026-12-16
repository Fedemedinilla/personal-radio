import type { NoteColor } from './types';

// SPEC §5.1: una barra fija abajo con tres pestañas, cada una con su color.
export type TabId = 'notas' | 'radio' | 'pausa';
export type Tab = { id: TabId; label: string; href: string; color: NoteColor };

export const TABS: readonly Tab[] = [
  { id: 'notas', label: 'Notas', href: '/', color: 'butter' },
  { id: 'radio', label: 'Radio', href: '/radio', color: 'sky' },
  { id: 'pausa', label: 'Pausa', href: '/pausa', color: 'sage' },
];

export function tabForPath(path: string): Tab | null {
  if (path === '/') return TABS[0];
  return TABS.find((t) => t.href !== '/' && (path === t.href || path.startsWith(`${t.href}/`))) ?? null;
}
