'use client';

import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { NOTE_COLORS, NOTE_MAX_LENGTH, type BoardNote, type NoteColor, type NoteUpdateInput } from '@/lib/types';
import { IconCheck, IconMic, IconSprout } from './icons';
import { NOTE_STYLES } from './noteColors';

type LoadState = 'loading' | 'ready' | 'error';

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

export function Board() {
  const [notes, setNotes] = useState<BoardNote[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  // La fecha es del cliente: el HTML se prerenderiza en el build y no puede traerla.
  const date = useSyncExternalStore(noop, todayLabel, () => '');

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
      setNotes((prev) => [note, ...prev]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
      return false;
    }
  }

  async function update(id: string, change: NoteUpdateInput) {
    const before = notes;
    setError(null);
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
    <div className="flex flex-col gap-6">
      <header className="pt-2">
        <p className="text-sm font-medium text-leaf-deep">
          {date || ' '}
        </p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Tus notas</h1>
      </header>

      <Composer onAdd={add} />

      {error && (
        <p role="alert" className="rounded-xl bg-blush px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {state === 'loading' && <p className="text-muted">Cargando…</p>}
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
        <p className="flex items-center gap-2 text-muted">
          <IconSprout size={22} className="shrink-0 text-moss" />
          No tenés nada pendiente. Anotá lo primero que se te cruce.
        </p>
      )}

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {open.map((note) => (
          <NoteCard key={note.id} note={note} onUpdate={update} onRemove={remove} />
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
    </div>
  );
}

function Composer({ onAdd }: { onAdd: (content: string, color: NoteColor) => Promise<boolean> }) {
  const [content, setContent] = useState('');
  const [color, setColor] = useState<NoteColor>('butter');
  const [saving, setSaving] = useState(false);
  const trimmed = content.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || saving) return;
    setSaving(true);
    if (await onAdd(trimmed, color)) setContent('');
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className={`rounded-2xl border-t-8 p-4 shadow-sm ${NOTE_STYLES[color].card}`}>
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
      <div className="mt-3 flex items-center justify-between gap-3">
        <ColorPicker value={color} onChange={setColor} name="new-color" />
        <button
          type="submit"
          disabled={!trimmed || saving}
          className="min-h-11 rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40"
        >
          {saving ? 'Guardando…' : 'Agregar'}
        </button>
      </div>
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
            className={`size-7 rounded-full border border-black/10 ${NOTE_STYLES[c].dot} peer-checked:ring-2 peer-checked:ring-leaf peer-checked:ring-offset-2 peer-focus-visible:ring-2 peer-focus-visible:ring-leaf-deep`}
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
}: {
  note: BoardNote;
  onUpdate: (id: string, change: NoteUpdateInput) => void;
  onRemove: (id: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isDone = note.status === 'done';

  return (
    <li className={`flex flex-col gap-3 rounded-2xl border-t-8 p-4 shadow-sm ${NOTE_STYLES[note.color].card} ${isDone ? 'opacity-60' : ''}`}>
      {note.status === 'included' && (
        <span className="flex items-center gap-1.5 self-start rounded-full bg-white/75 px-3 py-1 text-xs font-semibold">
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
          onClick={() => onUpdate(note.id, { status: isDone ? 'pending' : 'done' })}
          className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold hover:bg-black/5"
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
          className="min-h-11 rounded-full px-3 hover:bg-black/5"
        >
          Color
        </button>
        <span className="flex-1" />
        {confirming ? (
          <>
            <button type="button" onClick={() => onRemove(note.id)} className="min-h-11 rounded-full px-3 font-semibold text-red-700 hover:bg-black/5">
              Sí, borrar
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-full px-3 hover:bg-black/5">
              No
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-11 rounded-full px-3 text-muted hover:bg-black/5">
            Borrar
          </button>
        )}
      </div>
    </li>
  );
}
