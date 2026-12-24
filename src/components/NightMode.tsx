'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { NOTE_MAX_LENGTH, type NoteColor } from '@/lib/types';
import { fadeOut } from '@/lib/motion';
import { composeNightNote } from '@/lib/night';
import { IconMoon } from './icons';
import { FernFrond } from './illustrations';

/** Tarjeta del tablero después de las 21: invita a anotar lo de mañana. */
export function NightPrompt({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  return (
    <section
      aria-labelledby="night-prompt-title"
      className="rise relative overflow-hidden rounded-2xl border border-forest-muted/30 bg-forest p-4 text-forest-text shadow-sm [&_:focus-visible]:outline-sun"
    >
      <FernFrond className="absolute -right-3 -bottom-6 h-28 w-auto text-forest-leaf" />
      <div className="relative flex flex-col gap-3">
        <h2 id="night-prompt-title" className="flex items-center gap-2 font-semibold">
          <IconMoon size={20} className="text-sun" />
          Ya es de noche
        </h2>
        <p className="text-forest-muted">Anotá lo de mañana, cada cosa con su primer paso, y a dormir.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="min-h-11 rounded-full bg-sun px-5 text-sm font-semibold text-forest"
          >
            Anotar lo de mañana
          </button>
          <button type="button" onClick={onDismiss} className="min-h-11 rounded-full px-4 text-sm text-forest-muted">
            Ahora no
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Pantalla oscura y cálida (bosque de noche) para anotar lo de mañana.
 * Las notas se guardan como cualquier otra y quedan en el tablero.
 */
export function NightMode({
  onAdd,
  onClose,
  error,
}: {
  onAdd: (content: string, color: NoteColor) => Promise<boolean>;
  onClose: () => void;
  error: string | null;
}) {
  const [thing, setThing] = useState('');
  const [step, setStep] = useState('');
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const thingRef = useRef<HTMLInputElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const close = useCallback(async () => {
    await fadeOut(screen.current);
    onClose();
  }, [onClose]);
  const content = composeNightNote(thing, step);

  useEffect(() => {
    thingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && void close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!content || saving) return;
    setSaving(true);
    if (await onAdd(content, 'sage')) {
      setAdded((prev) => [...prev, content]);
      setThing('');
      setStep('');
      thingRef.current?.focus();
    }
    setSaving(false);
  }

  const field =
    'min-h-12 w-full rounded-xl border border-forest-muted/40 bg-forest-leaf px-4 text-forest-text placeholder:text-forest-muted focus:border-sun focus:outline-none';

  return (
    <div
      ref={screen}
      role="dialog"
      aria-modal="true"
      aria-labelledby="night-title"
      className="appear fixed inset-0 z-40 overflow-y-auto bg-forest text-forest-text [&_:focus-visible]:outline-sun"
    >
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-between">
        <FernFrond className="-mb-8 -ml-6 h-52 w-auto -scale-x-100 text-forest-leaf" />
        <FernFrond className="-mr-8 -mb-6 h-64 w-auto text-forest-leaf" late />
      </div>

      <div className="safe-area relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6">
        <header className="flex flex-col gap-2 pt-4">
          <IconMoon size={32} className="text-sun" />
          <h1 id="night-title" className="font-serif text-3xl font-semibold">
            Lo de mañana
          </h1>
          <p className="text-forest-muted">Una cosa por vez, con su primer paso. Lo que anotes queda en el tablero.</p>
        </header>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">¿Qué tenés que hacer?</span>
            <input
              ref={thingRef}
              value={thing}
              onChange={(e) => setThing(e.target.value)}
              maxLength={NOTE_MAX_LENGTH}
              placeholder="Llamar al vete"
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">¿Cuál es el primer paso?</span>
            <input
              value={step}
              onChange={(e) => setStep(e.target.value)}
              maxLength={NOTE_MAX_LENGTH}
              placeholder="Buscar el número"
              className={field}
            />
          </label>
          <button
            type="submit"
            disabled={!content || saving}
            className="min-h-11 self-start rounded-full bg-sun px-5 text-sm font-semibold text-forest disabled:opacity-40"
          >
            {saving ? 'Guardando…' : 'Anotar'}
          </button>
        </form>

        {error && (
          <p role="alert" className="rounded-xl bg-forest-leaf px-4 py-3 text-sm text-sun">
            {error}
          </p>
        )}

        {added.length > 0 && (
          <ul aria-label="Anotado esta noche" className="flex flex-col gap-2">
            {added.map((note, i) => (
              <li key={i} className="rise whitespace-pre-wrap rounded-2xl bg-forest-leaf px-4 py-3 leading-relaxed">
                {note}
              </li>
            ))}
          </ul>
        )}

        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void close()}
          className="relative min-h-12 w-full rounded-full border border-forest-muted/50 bg-forest-leaf font-semibold"
        >
          Listo, a dormir
        </button>
      </div>
    </div>
  );
}
