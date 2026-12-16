import type { Metadata } from 'next';
import { Pause } from '@/components/Pause';

export const metadata: Metadata = { title: 'Pausa' };

export default function PausePage() {
  return (
    <main className="safe-area with-tabs mx-auto min-h-dvh w-full max-w-md">
      <Pause />
    </main>
  );
}
