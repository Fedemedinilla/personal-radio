import { Board } from '@/components/Board';
import { OpenRadioOnEpisodeDay } from '@/components/OpenRadioOnEpisodeDay';

export default function Home() {
  return (
    <main className="safe-area with-tabs mx-auto min-h-dvh w-full max-w-3xl">
      <OpenRadioOnEpisodeDay />
      <Board />
    </main>
  );
}
