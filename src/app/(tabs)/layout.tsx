import type { ReactNode } from 'react';
import { TabBar } from '@/components/TabBar';
import { ThemeSync } from '@/components/ThemeSync';
import { Welcome } from '@/components/Welcome';
import { THEME_SCRIPT } from '@/lib/theme';

// Notas, Radio y Pausa comparten la barra de pestañas, la bienvenida y el tema de noche.
// El script corre antes de pintar, así de noche no aparece un flash de papel.
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <ThemeSync />
      {children}
      <TabBar />
      <Welcome />
    </>
  );
}
