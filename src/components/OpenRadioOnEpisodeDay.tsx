'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { localDate } from '@/lib/episode-date';
import { OPENED_RADIO_KEY, shouldOpenRadio } from '@/lib/open-radio';
import type { EpisodeView } from '@/lib/types';

type NavigatorIOS = Navigator & { standalone?: boolean };

function isStandalone(): boolean {
  return (navigator as NavigatorIOS).standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);
}

function readOpened(): string | null {
  try {
    return localStorage.getItem(OPENED_RADIO_KEY);
  } catch {
    return null;
  }
}

/** En el tablero: los días de episodio, la primera vez, lleva a Radio. No dibuja nada. */
export function OpenRadioOnEpisodeDay() {
  const router = useRouter();

  useEffect(() => {
    const now = new Date();
    const lastOpenedDate = readOpened();
    // Sin instalar o ya abierta hoy: ni se piden los episodios.
    if (!shouldOpenRadio({ now, standalone: isStandalone(), lastOpenedDate, latestEpisodeDate: localDate(now) })) return;
    let alive = true;
    fetch('/api/episodes', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ episodes: EpisodeView[] }>) : null))
      .then((body) => {
        const latest = body?.episodes[0]?.publish_date ?? null;
        if (!alive || !shouldOpenRadio({ now, standalone: true, lastOpenedDate, latestEpisodeDate: latest })) return;
        try {
          localStorage.setItem(OPENED_RADIO_KEY, localDate(now));
        } catch {
          // Sin localStorage (modo privado): abre igual, y mañana vuelve a mirar.
        }
        router.replace('/radio');
      })
      .catch(() => {
        // Sin red se queda en Notas: es lo más seguro.
      });
    return () => {
      alive = false;
    };
  }, [router]);

  return null;
}
