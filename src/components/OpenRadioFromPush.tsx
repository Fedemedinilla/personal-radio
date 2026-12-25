'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Con la app abierta, tocar el aviso lleva a Radio sin recargar (public/sw.js). No dibuja nada. */
export function OpenRadioFromPush() {
  const router = useRouter();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent<{ type?: string } | null>) => {
      if (event.data?.type === 'open-radio') router.push('/radio');
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [router]);

  return null;
}
