'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { NOTE_COLORS, NOTE_MAX_LENGTH, type BoardNote, type NoteColor, type NoteUpdateInput } from '@/lib/types';
import { fadeOut, glide, layoutOf, prefersMotion, type Layout } from '@/lib/motion';
import { isNightTime, nightKey } from '@/lib/night';
import { IconCheck, IconLeaf, IconMic } from './icons';
import { FernFrond, SeedSprout } from './illustrations';
import { NightMode, NightPrompt } from './NightMode';
import { NOTE_STYLES } from './noteColors';

type LoadState = 'loading' | 'ready' | 'error';
type FallingLeaf = { key: number; x: number; y: number };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    cache: 'no-store',
  });
  if (res.status === 401) {
    window.location.reload();
    throw new Error('Sin acceso');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? 'No se pudo guardar');
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

function todayLabel(): string {
  const label = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const noop = () => () => {};

// La tarjeta de noche: aparece después de las 21 y «Ahora no» la esconde
// hasta la noche siguiente. Se revisa cada minuto, así aparece sin recargar.
const NIGHT_DISMISSED = 'pr-night-dismissed';
const NIGHT_EVENT = 'pr-night-change';

function subscribeNight(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  window.addEventListener(NIGHT_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener(NIGHT_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function nightPromptVisible(): boolean {
  const now = new Date();
  if (!isNightTime(now)) return false;
  try {
    return window.localStorage.getItem(NIGHT_DISMISSED) !== nightKey(now);
  } catch {
    return true;
  }
}

function dismissNight() {
  try {
    window.localStorage.setItem(NIGHT_DISMISSED, nightKey(new Date()));
  } catch {
    // Sin localStorage (navegación privada) la tarjeta vuelve a aparecer: no pasa nada.
  }
  window.dispatchEvent(new Event(NIGHT_EVENT));
}

export function Board() {
  const [notes, setNotes] = useState<BoardNote[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  // La fecha es del cliente: el HTML se prerenderiza en el build y no puede traerla.
  const date = useSyncExternalStore(noop, todayLabel, () => '');
  const [falling, setFalling] = useState<FallingLeaf[]>([]);
  const showNightPrompt = useSyncExternalStore(subscribeNight, nightPromptVisible, () => false);
  const [nightOpen, setNightOpen] = useState(false);
  const closeNight = useCallback(() => {
    dismissNight();
    setNightOpen(false);
  }, []);
  const fallKey = useRef(0);
  // Cuando una nota entra o sale, las demás se deslizan a su lugar nuevo en vez de saltar.
  const board = useRef<HTMLDivElement>(null);
  const before = useRef<Layout | null>(null);
  const keepLayout = () => {
    before.current = layoutOf(board.current?.querySelectorAll<HTMLElement>('[data-note]') ?? []);
  };
  useLayoutEffect(() => {
    if (before.current) glide(before.current);
    before.current = null;
  }, [notes]);

  // Al marcar una nota como hecha cae una hoja desde el botón. Con «Reducir
  // movimiento» no se agrega: sin animación no habría animationend que la saque.
  function dropLeaf(from: DOMRect) {
    if (!prefersMotion(window.matchMedia?.bind(window))) return;
    const key = ++fallKey.current;
    setFalling((prev) => [...prev, { key, x: from.left + 8, y: from.top + from.height / 2 - 10 }]);
  }

  const load = useCallback(() => {
    return api<{ notes: BoardNote[] }>('/api/notes').then(
      (data) => {
        setNotes(data.notes);
        setState('ready');
      },
      () => setState('error'),
    );
  }, []);

  useEffect(() => {
    let active = true;
    api<{ notes: BoardNote[] }>('/api/notes').then(
      (data) => {
        if (!active) return;
        setNotes(data.notes);
        setState('ready');
      },
      () => active && setState('error'),
    );
    return () => {
      active = false;
    };
  }, []);

  async function add(content: string, color: NoteColor): Promise<boolean> {
    setError(null);
    try {
      const { note } = await api<{ note: BoardNote }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ content, color }),
      });
      keepLayout();
      setNotes((prev) => [note, ...prev]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
      return false;
    }
  }

  // Buzón «Para Fede»: la nota sale para Federico y no entra al tablero.
  async function sendToFede(content: string): Promise<boolean> {
    setError(null);
    try {
      await api<{ sent: true }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ content, forFede: true }),
      });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo mandar');
      return false;
    }
  }

  async function update(id: string, change: NoteUpdateInput) {
    const before = notes;
    setError(null);
    keepLayout();
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...change } : n)));
    try {
      const { note } = await api<{ note: BoardNote }>(`/api/notes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(change),
      });
      setNotes((prev) => prev.map((n) => (n.id === id ? note : n)));
    } catch (e) {
      setNotes(before);
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    }
  }

  async function remove(id: string) {
    const before = notes;
    setError(null);
    keepLayout();
    setNotes((prev) => prev.filter((n) => n.id !== id));
    try {
      await api<null>(`/api/notes/${id}`, { method: 'DELETE' });
    } catch (e) {
      setNotes(before);
      setError(e instanceof Error ? e.message : 'No se pudo borrar');
    }
  }

  const open = notes.filter((n) => n.status !== 'done');
  const done = notes.filter((n) => n.status === 'done');

  return (
    <>
    {/* Con la pantalla de noche abierta, el tablero de atrás queda fuera de foco y del lector de pantalla. */}
    <div ref={board} className="flex flex-col gap-6" inert={nightOpen}>
      <header className="relative pt-2">
        <FernFrond className="absolute -top-5 right-0 h-24 w-auto text-moss opacity-70" />
        <FernFrond className="absolute -top-3 right-9 h-[4.5rem] w-auto -scale-x-100 text-leaf opacity-40" late />
        <p className="relative text-sm font-medium text-leaf-deep">
          {date || ' '}
        </p>
        <h1 className="relative font-serif text-3xl font-semibold tracking-tight">Tus notas</h1>
      </header>

      {showNightPrompt && !nightOpen && <NightPrompt onOpen={() => setNightOpen(true)} onDismiss={dismissNight} />}

      <Composer onAdd={add} onSendToFede={sendToFede} />

      {error && (
        <p role="alert" className="rounded-xl bg-blush px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {state === 'loading' && (
        <p role="status" className="flex items-center gap-3 text-muted">
          <SeedSprout growing className="size-10 shrink-0 text-moss" />
          Cargando tus notas…
        </p>
      )}
      {state === 'error' && (
        <div className="flex items-center gap-3 text-muted">
          <p>No pude traer las notas.</p>
          <button type="button" onClick={() => {
            setState('loading');
            void load();
          }} className="underline underline-offset-4">
            Reintentar
          </button>
        </div>
      )}

      {state === 'ready' && open.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-muted">
          <SeedSprout className="size-20 text-moss" />
          <p>No tenés nada pendiente. Anotá lo primero que se te cruce.</p>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {open.map((note) => (
          <NoteCard key={note.id} note={note} onUpdate={update} onRemove={remove} onDone={dropLeaf} />
        ))}
      </ul>

      {done.length > 0 && (
        <section className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="self-start text-sm text-muted underline underline-offset-4"
          >
            {showDone ? 'Ocultar las hechas' : `Ver las hechas (${done.length})`}
          </button>
          {showDone && (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {done.map((note) => (
                <NoteCard key={note.id} note={note} onUpdate={update} onRemove={remove} />
              ))}
            </ul>
          )}
        </section>
      )}

      {falling.map((leaf) => (
        <span
          key={leaf.key}
          aria-hidden
          className="leaf-fall pointer-events-none fixed z-50 text-moss"
          style={{ left: leaf.x, top: leaf.y }}
          onAnimationEnd={() => setFalling((prev) => prev.filter((l) => l.key !== leaf.key))}
        >
          <IconLeaf size={22} />
        </span>
      ))}
    </div>
    {nightOpen && <NightMode onAdd={add} onClose={closeNight} error={error} />}
    </>
  );
}

function Composer({
  onAdd,
  onSendToFede,
}: {
  onAdd: (content: string, color: NoteColor) => Promise<boolean>;
  onSendToFede: (content: string) => Promise<boolean>;
}) {
  const [content, setContent] = useState('');
  const [color, setColor] = useState<NoteColor>('butter');
  const [forFede, setForFede] = useState(false);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const trimmed = content.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || saving) return;
    setSaving(true);
    setSent(false);
    const ok = forFede ? await onSendToFede(trimmed) : await onAdd(trimmed, color);
    if (ok) {
      setContent('');
      if (forFede) {
        setSent(true);
        setForFede(false);
      }
    }
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className={`soft flex flex-col rounded-2xl border-t-8 p-4 shadow-sm ${NOTE_STYLES[color].card}`}>
      <label htmlFor="new-note" className="sr-only">
        Nota nueva
      </label>
      <textarea
        id="new-note"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        maxLength={NOTE_MAX_LENGTH}
        rows={3}
        placeholder="¿Qué no te querés olvidar?"
        className="w-full resize-none bg-transparent leading-relaxed outline-none placeholder:text-muted"
      />
      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 self-start text-sm">
        <input
          type="checkbox"
          checked={forFede}
          onChange={(e) => {
            setForFede(e.target.checked);
            setSent(false);
          }}
          className="size-5 accent-leaf"
        />
        <span>
          <span className="font-semibold">Para Fede</span>
          <span className="text-muted"> · no queda en el tablero, la lee él</span>
        </span>
      </label>
      <div className="mt-2 flex items-center justify-between gap-3">
        {forFede ? <span /> : <ColorPicker value={color} onChange={setColor} name="new-color" />}
        <button
          type="submit"
          disabled={!trimmed || saving}
          className="min-h-11 rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40"
        >
          {saving ? 'Guardando…' : forFede ? 'Mandar a Fede' : 'Agregar'}
        </button>
      </div>
      <p role="status" className="text-sm font-medium text-leaf-deep empty:hidden">
        {sent ? 'Se la mandaste a Fede.' : ''}
      </p>
    </form>
  );
}

function ColorPicker({ value, onChange, name }: { value: NoteColor; onChange: (c: NoteColor) => void; name: string }) {
  return (
    <fieldset className="flex gap-2">
      <legend className="sr-only">Color</legend>
      {NOTE_COLORS.map((c) => (
        <label key={c} className="relative flex size-9 cursor-pointer items-center justify-center">
          <input
            type="radio"
            name={name}
            value={c}
            checked={value === c}
            onChange={() => onChange(c)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className={`soft size-7 rounded-full border border-ink/15 ${NOTE_STYLES[c].dot} peer-checked:ring-2 peer-checked:ring-leaf peer-checked:ring-offset-2 peer-focus-visible:ring-2 peer-focus-visible:ring-leaf-deep`}
          />
          <span className="sr-only">{NOTE_STYLES[c].label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function NoteCard({
  note,
  onUpdate,
  onRemove,
  onDone,
}: {
  note: BoardNote;
  onUpdate: (id: string, change: NoteUpdateInput) => void;
  onRemove: (id: string) => void;
  onDone?: (from: DOMRect) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isDone = note.status === 'done';
  const card = useRef<HTMLLIElement>(null);
  const leaving = useRef(false);

  // La nota se desvanece antes de cambiar de lista o borrarse. Un segundo toque mientras tanto no cuenta.
  async function leave(then: () => void) {
    if (leaving.current) return;
    leaving.current = true;
    await fadeOut(card.current);
    leaving.current = false;
    then();
  }

  return (
    <li ref={card} data-note className={`rise soft flex flex-col gap-3 rounded-2xl border-t-8 p-4 shadow-sm ${NOTE_STYLES[note.color].card} ${isDone ? 'opacity-60' : ''}`}>
      {note.status === 'included' && (
        <span className="flex items-center gap-1.5 self-start rounded-full bg-paper/75 px-3 py-1 text-xs font-semibold">
          <IconMic size={14} className="text-leaf" />
          En tu episodio
        </span>
      )}
      <p className={`whitespace-pre-wrap break-words leading-relaxed ${isDone ? 'line-through' : ''}`}>{note.content}</p>

      {picking && (
        <ColorPicker
          value={note.color}
          name={`color-${note.id}`}
          onChange={(c) => {
            setPicking(false);
            onUpdate(note.id, { color: c });
          }}
        />
      )}

      <div className="flex items-center gap-1 text-sm">
        <button
          type="button"
          onClick={(e) => {
            if (!isDone) onDone?.(e.currentTarget.getBoundingClientRect());
            void leave(() => onUpdate(note.id, { status: isDone ? 'pending' : 'done' }));
          }}
          className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold hover:bg-ink/5"
        >
          {isDone ? (
            'Volver a pendiente'
          ) : (
            <>
              <IconCheck size={18} className="text-leaf" />
              Hecha
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => setPicking((v) => !v)}
          aria-expanded={picking}
          className="min-h-11 rounded-full px-3 hover:bg-ink/5"
        >
          Color
        </button>
        <span className="flex-1" />
        {confirming ? (
          <>
            <button type="button" onClick={() => void leave(() => onRemove(note.id))} className="min-h-11 rounded-full px-3 font-semibold text-danger hover:bg-ink/5">
              Sí, borrar
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-full px-3 hover:bg-ink/5">
              No
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-11 rounded-full px-3 text-muted hover:bg-ink/5">
            Borrar
          </button>
        )}
      </div>
    </li>
  );
}
