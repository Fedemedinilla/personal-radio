'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { newSession, saveSession, startOver, unlock, type Session } from '@/lib/notes-client';
import type { NoteVault } from '@/lib/types';
import { formatCode, parseCode } from '@/lib/vault';

// La clave de las notas (SPEC D12): crearla, ponerla en otro teléfono y volver a verla.

const CARD = 'rise flex flex-col gap-4 rounded-2xl border-t-8 border-t-sage-edge bg-sage p-4 shadow-sm';
const MAIN = 'min-h-12 rounded-full bg-leaf px-5 font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40';
const LINK = 'min-h-11 self-start text-sm underline underline-offset-4';

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo guardar');

function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p aria-label="Tu clave" role="group" className="select-all break-words rounded-xl bg-paper px-4 py-3 text-center font-mono text-lg tracking-wide">
        <span className="inline-block max-w-[17ch]">{formatCode(code)}</span>
      </p>
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(formatCode(code)).then(() => setCopied(true), () => setCopied(false))}
        className={LINK}
      >
        {copied ? 'Copiada' : 'Copiar la clave'}
      </button>
    </div>
  );
}

/** La primera vez: muestra la clave y no deja seguir hasta que diga que la guardó. */
export function NewNotesKey({ onReady }: { onReady: () => Promise<void> }) {
  const [session, setSession] = useState<Session | null>(null);
  const [kept, setKept] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    newSession().then(
      (s) => active && setSession(s),
      () => active && setError('Este navegador no puede cifrar las notas.'),
    );
    return () => {
      active = false;
    };
  }, []);

  async function start() {
    if (!session || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveSession(session);
      await onReady();
    } catch (e) {
      setError(messageOf(e));
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="new-key-title" className={CARD}>
      <h2 id="new-key-title" className="font-serif text-2xl font-semibold">
        Guardá tu clave
      </h2>
      <p>Con esta clave se cifran tus notas. Este teléfono la recuerda. La vas a necesitar si lo cambiás o si borrás la app.</p>
      {session && <Code code={session.code} />}
      <p>Nadie más la tiene. Si la perdés, tus notas no se pueden recuperar.</p>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} className="size-5 accent-leaf" />
        Ya la guardé en un lugar seguro
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button type="button" onClick={() => void start()} disabled={!session || !kept || saving} className={MAIN}>
        {saving ? 'Guardando…' : 'Empezar a anotar'}
      </button>
    </section>
  );
}

/** Hay notas y este teléfono no tiene la clave. */
export function OpenNotesKey({ vault, onReady }: { vault: NoteVault; onReady: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const code = parseCode(text);
    if (code && (await unlock(vault, code))) return onReady();
    setError('Esa no es la clave. Son 24 letras y números.');
    setBusy(false);
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await startOver(vault);
      await onReady();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="open-key-title" className={CARD}>
      <h2 id="open-key-title" className="font-serif text-2xl font-semibold">
        Poné tu clave
      </h2>
      <p>Tus notas están cifradas y este teléfono todavía no tiene la clave.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Tu clave</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-12 w-full rounded-xl border border-ink/20 bg-paper px-4 font-mono"
          />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" disabled={!text.trim() || busy} className={MAIN}>
          Abrir mis notas
        </button>
      </form>
      {lost ? (
        <div className="flex flex-col gap-2">
          <p>Sin la clave no hay forma de abrir las notas que ya escribiste. Podés borrarlas y empezar con una clave nueva.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void reset()} disabled={busy} className="min-h-11 rounded-full px-3 font-semibold text-danger hover:bg-ink/5">
              Sí, borrar todas las notas
            </button>
            <button type="button" onClick={() => setLost(false)} className="min-h-11 rounded-full px-3 hover:bg-ink/5">
              No
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setLost(true)} className={LINK}>
          Perdí la clave
        </button>
      )}
    </section>
  );
}

/** Al pie del tablero, por si no la guardó o quiere pasarla a otro teléfono. */
export function ShowNotesKey({ code }: { code: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => setShown((v) => !v)} aria-expanded={shown} className={`${LINK} text-muted`}>
        {shown ? 'Ocultar mi clave' : 'Ver mi clave'}
      </button>
      {shown && <Code code={code} />}
    </div>
  );
}
