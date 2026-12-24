'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { KIND_LABELS, usedLabel } from '@/lib/list-labels';
import {
  RECOMMENDATION_KINDS,
  RECOMMENDATION_NOTE_MAX_LENGTH,
  RECOMMENDATION_TITLE_MAX_LENGTH,
  TOPIC_MAX_LENGTH,
  type Recommendation,
  type RecommendationKind,
  type Topic,
} from '@/lib/types';

type Load<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: T[] };

const INPUT =
  'min-h-11 w-full rounded-xl border border-black/15 bg-paper px-3 text-base outline-none focus:border-leaf-deep';
const SUBMIT =
  'min-h-11 self-start rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  if (!res.ok) throw new Error(String(res.status));
  return (res.status === 204 ? null : await res.json()) as T;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return fetchJson<T>(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Trae una lista al montar y la deja en estado. */
function useList<T>(url: string, key: string) {
  const [state, setState] = useState<Load<T>>({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    fetchJson<Record<string, T[]>>(url).then(
      (body) => active && setState({ kind: 'ready', items: body[key] ?? [] }),
      () => active && setState({ kind: 'error' }),
    );
    return () => {
      active = false;
    };
  }, [url, key]);
  return [state, setState] as const;
}

function ListShell<T extends { id: string }>({
  id,
  title,
  hint,
  state,
  empty,
  form,
  renderItem,
  onDelete,
}: {
  id: string;
  title: string;
  hint: string;
  state: Load<T>;
  empty: string;
  form: ReactNode;
  renderItem: (item: T) => ReactNode;
  onDelete: (item: T) => Promise<void>;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-serif text-2xl font-semibold">
        {title}
      </h2>
      <p className="text-sm text-muted">{hint}</p>
      {form}
      {state.kind === 'loading' && <p className="text-muted">Cargando…</p>}
      {state.kind === 'error' && <p className="text-muted">No pude traer la lista. Recargá la página.</p>}
      {state.kind === 'ready' && state.items.length === 0 && <p className="text-muted">{empty}</p>}
      {state.kind === 'ready' && state.items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {state.items.map((item) => (
            <li key={item.id} className="rise flex items-start justify-between gap-3 rounded-2xl bg-fern/60 p-3">
              <div className="min-w-0 flex-1">{renderItem(item)}</div>
              <DeleteButton onConfirm={() => onDelete(item)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeleteButton({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="min-h-11 shrink-0 rounded-full px-3 text-sm text-muted hover:bg-black/5">
        Borrar
      </button>
    );
  }
  return (
    <span className="flex shrink-0 gap-1">
      <button type="button" onClick={() => void onConfirm()} className="min-h-11 rounded-full px-3 text-sm font-semibold text-danger hover:bg-black/5">
        Sí, borrar
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-full px-3 text-sm hover:bg-black/5">
        No
      </button>
    </span>
  );
}

export function TopicList() {
  const [state, setState] = useList<Topic>('/api/fede/topics', 'topics');
  const [topic, setTopic] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!topic.trim() || saving) return;
    setSaving(true);
    try {
      const body = await postJson<{ topic: Topic }>('/api/fede/topics', { topic });
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', items: [body.topic, ...s.items] } : s));
      setTopic('');
      setStatus('Tema guardado.');
    } catch {
      setStatus('No se guardó. Probá de nuevo.');
    }
    setSaving(false);
  }

  async function remove(item: Topic) {
    try {
      await fetchJson<null>(`/api/fede/topics/${item.id}`, { method: 'DELETE' });
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', items: s.items.filter((t) => t.id !== item.id) } : s));
      setStatus('Tema borrado.');
    } catch {
      setStatus('No se borró. Probá de nuevo.');
    }
  }

  return (
    <ListShell
      id="topics-title"
      title="Temas"
      hint="Cada episodio trae un dato curioso de uno de estos temas, primero el que hace más tiempo que no sale."
      state={state}
      empty="Todavía no cargaste temas."
      onDelete={remove}
      renderItem={(t) => (
        <>
          <p className="break-words leading-relaxed">{t.topic}</p>
          <p className="text-sm text-muted">{usedLabel(t.last_used_at)}</p>
        </>
      )}
      form={
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor="new-topic" className="text-sm font-semibold">
            Tema nuevo
          </label>
          <input
            id="new-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={TOPIC_MAX_LENGTH}
            autoComplete="off"
            className={INPUT}
          />
          <button type="submit" disabled={!topic.trim() || saving} className={SUBMIT}>
            Agregar tema
          </button>
          <p role="status" className="min-h-5 text-sm text-muted">
            {status}
          </p>
        </form>
      }
    />
  );
}

export function RecommendationList() {
  const [state, setState] = useList<Recommendation>('/api/fede/recommendations', 'recommendations');
  const [kind, setKind] = useState<RecommendationKind>('song');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const body = await postJson<{ recommendation: Recommendation }>('/api/fede/recommendations', {
        kind,
        title,
        note,
      });
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', items: [body.recommendation, ...s.items] } : s));
      setTitle('');
      setNote('');
      setStatus('Recomendación guardada.');
    } catch {
      setStatus('No se guardó. Probá de nuevo.');
    }
    setSaving(false);
  }

  async function remove(item: Recommendation) {
    try {
      await fetchJson<null>(`/api/fede/recommendations/${item.id}`, { method: 'DELETE' });
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', items: s.items.filter((r) => r.id !== item.id) } : s));
      setStatus('Recomendación borrada.');
    } catch {
      setStatus('No se borró. Probá de nuevo.');
    }
  }

  return (
    <ListShell
      id="recs-title"
      title="Recomendaciones"
      hint="Canciones, libros, películas y lugares. Cada episodio trae una."
      state={state}
      empty="Todavía no cargaste recomendaciones."
      onDelete={remove}
      renderItem={(r) => (
        <>
          <p className="text-sm font-semibold text-leaf-deep">{KIND_LABELS[r.kind]}</p>
          <p className="break-words leading-relaxed">{r.title}</p>
          {r.note && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{r.note}</p>}
          <p className="text-sm text-muted">{usedLabel(r.used_at)}</p>
        </>
      )}
      form={
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor="new-rec-kind" className="text-sm font-semibold">
            Tipo
          </label>
          <select
            id="new-rec-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as RecommendationKind)}
            className={INPUT}
          >
            {RECOMMENDATION_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <label htmlFor="new-rec-title" className="text-sm font-semibold">
            Título
          </label>
          <input
            id="new-rec-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={RECOMMENDATION_TITLE_MAX_LENGTH}
            autoComplete="off"
            className={INPUT}
          />
          <label htmlFor="new-rec-note" className="text-sm font-semibold">
            Por qué se la recomendás (opcional)
          </label>
          <textarea
            id="new-rec-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={RECOMMENDATION_NOTE_MAX_LENGTH}
            rows={2}
            className={`${INPUT} resize-none py-2 leading-relaxed`}
          />
          <button type="submit" disabled={!title.trim() || saving} className={SUBMIT}>
            Agregar recomendación
          </button>
          <p role="status" className="min-h-5 text-sm text-muted">
            {status}
          </p>
        </form>
      }
    />
  );
}
