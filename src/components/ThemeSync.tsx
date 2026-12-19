'use client';

import { useEffect } from 'react';
import { applyTheme, themeFor } from '@/lib/theme';

/** Revisa la hora cada minuto: a las 21 pasa al tema de noche y a las 5 vuelve. Al salir de las pestañas, lo saca. */
export function ThemeSync() {
  useEffect(() => {
    const tick = () => applyTheme(themeFor(new Date()));
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => {
      window.clearInterval(id);
      applyTheme('day');
    };
  }, []);
  return null;
}
