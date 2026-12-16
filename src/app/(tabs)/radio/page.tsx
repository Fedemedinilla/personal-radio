import type { Metadata } from 'next';
import { IconRadio } from '@/components/icons';
import { FernFrond, SeedSprout } from '@/components/illustrations';

export const metadata: Metadata = { title: 'Radio' };

// Hasta la etapa 2 (SPEC §6) no hay episodios: la pestaña muestra su estado vacío.
export default function RadioPage() {
  return (
    <main className="safe-area with-tabs mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6">
      <header className="relative pt-2">
        <FernFrond className="absolute -top-5 right-0 h-24 w-auto text-moss opacity-70" />
        <h1 className="relative flex items-center gap-2 font-serif text-3xl font-semibold tracking-tight">
          <IconRadio size={28} className="text-leaf" />
          Radio
        </h1>
      </header>
      <section className="flex flex-col items-center gap-3 rounded-2xl border-t-8 border-t-sky-edge bg-sky px-4 py-8 text-center">
        <SeedSprout className="size-20 text-moss" />
        <h2 className="font-semibold">Todavía no hay episodios</h2>
        <p className="text-muted">Salen los lunes, miércoles y viernes. Cuando esté el primero, lo vas a escuchar acá.</p>
      </section>
    </main>
  );
}
