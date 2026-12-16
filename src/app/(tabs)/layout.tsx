import type { ReactNode } from 'react';
import { TabBar } from '@/components/TabBar';
import { Welcome } from '@/components/Welcome';

// Notas, Radio y Pausa comparten la barra de pestañas y la bienvenida.
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <TabBar />
      <Welcome />
    </>
  );
}
