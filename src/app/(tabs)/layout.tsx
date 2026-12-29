import type { ReactNode } from 'react';
import { MiniPlayer } from '@/components/MiniPlayer';
import { OpenRadioFromPush } from '@/components/OpenRadioFromPush';
import { PrivacyIntro } from '@/components/PrivacyIntro';
import { PlayerProvider } from '@/components/PlayerProvider';
import { TabBar } from '@/components/TabBar';
import { ThemeSync } from '@/components/ThemeSync';
import { Welcome } from '@/components/Welcome';
import { THEME_SCRIPT } from '@/lib/theme';

// Notas, Radio y Pausa comparten el reproductor, la barra de pestañas, la bienvenida, el mensaje de privacidad y el tema de noche.
// El script corre antes de pintar, así de noche no aparece un flash de papel.
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <ThemeSync />
      <OpenRadioFromPush />
      <PlayerProvider>
        {children}
        <div className="fixed inset-x-0 bottom-0 z-30">
          <MiniPlayer />
          <TabBar />
        </div>
      </PlayerProvider>
      <Welcome />
      <PrivacyIntro />
    </>
  );
}
