'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { songDurationLabel, titleFromFileName } from '@/lib/playlist';
import { SONG_MAX_BYTES, SONG_NOTE_MAX_LENGTH, SONG_TITLE_MAX_LENGTH, type Song } from '@/lib/types';

// «Tus canciones» en /fede (radio-8). La subida va en tres pasos:
// 1. el servidor crea la canción pendiente y firma una dirección de subida;
// 2. el navegador sube el MP3 directo a Storage (no pasa por Vercel, que corta en 4,5 MB);
// 3. el servidor revisa que el archivo esté y la pasa a lista. Recién ahí ella la ve en Radio.
const INPUT =
  'min-h-11 w-full rounded-xl border border-black/15 bg-paper px-3 text-base outline-none focus:border-leaf-deep';
const SUBMIT =
  'min-h-11 self-start rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40';
const SMALL = 'min-h-11 min-w-11 shrink-0 rounded-full px-3 text-sm hover:bg-black/5 disabled:opacity-30';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; songs: Song[] };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  if (!res.ok) throw new Error(String(res.status));
  return (res.status === 204 ? null : await res.json()) as T;
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

/** La duración del MP3, leída por el navegador antes de subirlo. */
function readDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = () => URL.revokeObjectURL(url);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      done();
      if (Number.isFinite(audio.duration) && audio.duration > 0) resolve(audio.duration);
      else reject(new Error('sin duración'));
    };
    audio.onerror = () => {
      done();
      reject(new Error('no es audio'));
    };
    audio.src = url;
  });
}

async function uploadSong(file: File, title: string, note: string): Promise<void> {
  const duration = await readDuration(file);
  const { song, upload } = await api<{ song: Song; upload: { url: string } }>(
    '/api/fede/songs',
    json('POST', { title, note, size_bytes: file.size }),
  );
  const put = await fetch(upload.url, {
    method: 'PUT',
    headers: { 'content-type': 'audio/mpeg', 'x-upsert': 'false', 'cache-control': 'max-age=3600' },
    body: file,
  });
  if (!put.ok) throw new Error(`Storage respondió ${put.status}`);
  await api(`/api/fede/songs/${song.id}/ready`, json('POST', { duration_sec: duration }));
}

export function FedeSongs() {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = () =>
    api<{ songs: Song[] }>('/api/fede/songs').then(
      (body) => setState({ kind: 'ready', songs: body.songs }),
      () => setState({ kind: 'error' }),
    );

  useEffect(() => {
    let alive = true;
    api<{ songs: Song[] }>('/api/fede/songs').then(
      (body) => alive && setState({ kind: 'ready', songs: body.songs }),
      () => alive && setState({ kind: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, []);

  function pick(f: File | null) {
    setStatus('');
    if (!f) return setFile(null);
    if (f.type && f.type !== 'audio/mpeg') {
      setStatus('Tiene que ser un MP3.');
      return setFile(null);
    }
    if (f.size > SONG_MAX_BYTES) {
      setStatus('Pesa más de 20 MB. Bajala de Suno en MP3, que pesa menos.');
      return setFile(null);
    }
    setFile(f);
    if (!title.trim()) setTitle(titleFromFileName(f.name).slice(0, SONG_TITLE_MAX_LENGTH));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || !title.trim() || busy) return;
    setBusy(true);
    setStatus('Subiendo… no cierres la página.');
    try {
      await uploadSong(file, title, note);
      setFile(null);
      setTitle('');
      setNote('');
      if (fileRef.current) fileRef.current.value = '';
      setStatus('Canción subida. Ya aparece en Radio.');
    } catch {
      setStatus('No se subió. Probá de nuevo; si quedó a medias, borrala de la lista.');
    }
    await reload();
    setBusy(false);
  }

  async function move(i: number, delta: -1 | 1) {
    if (state.kind !== 'ready') return;
    const songs = [...state.songs];
    const j = i + delta;
    if (j < 0 || j >= songs.length) return;
    [songs[i], songs[j]] = [songs[j], songs[i]];
    setState({ kind: 'ready', songs });
    try {
      await api('/api/fede/songs/order', json('PUT', { ids: songs.map((s) => s.id) }));
    } catch {
      setStatus('No se guardó el orden. Recargá la página.');
    }
  }

  async function remove(song: Song) {
    try {
      await api(`/api/fede/songs/${song.id}`, { method: 'DELETE' });
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', songs: s.songs.filter((x) => x.id !== song.id) } : s));
    } catch {
      setStatus('No se borró. Probá de nuevo.');
    }
  }

  return (
    <section aria-labelledby="fede-canciones" className="flex flex-col gap-3">
      <h2 id="fede-canciones" className="font-serif text-2xl font-semibold">
        Tus canciones
      </h2>
      <p className="text-sm text-muted">
        Las que hiciste con Suno. Bajalas en MP3 y subilas de a una: aparecen en Radio en este orden. Ella no puede subir ni borrar.
      </p>

      <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl bg-fern/60 p-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Archivo MP3
          <input
            ref={fileRef}
            type="file"
            accept="audio/mpeg,.mp3"
            onChange={(e) => pick(e.currentTarget.files?.[0] ?? null)}
            className="min-h-11 text-base font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Título
          <input value={title} onChange={(e) => setTitle(e.currentTarget.value)} maxLength={SONG_TITLE_MAX_LENGTH} className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Una línea tuya (opcional)
          <input value={note} onChange={(e) => setNote(e.currentTarget.value)} maxLength={SONG_NOTE_MAX_LENGTH} className={INPUT} />
        </label>
        <button type="submit" disabled={!file || !title.trim() || busy} className={SUBMIT}>
          {busy ? 'Subiendo…' : 'Subir canción'}
        </button>
        <p role="status" className="min-h-5 text-sm text-muted">
          {status}
        </p>
      </form>

      {state.kind === 'loading' && <p className="text-muted">Cargando…</p>}
      {state.kind === 'error' && <p className="text-muted">No pude traer las canciones. Recargá la página.</p>}
      {state.kind === 'ready' && state.songs.length === 0 && <p className="text-muted">Todavía no subiste ninguna.</p>}
      {state.kind === 'ready' && state.songs.length > 0 && (
        <ol className="flex flex-col gap-2">
          {state.songs.map((song, i) => (
            <li key={song.id} className="rise flex items-center gap-2 rounded-2xl bg-fern/60 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{song.title}</p>
                <p className="text-sm text-muted">
                  {song.status === 'ready' ? songDurationLabel(song.duration_sec) || 'Lista' : 'A medio subir: borrala y subila de nuevo'}
                </p>
              </div>
              <button type="button" onClick={() => void move(i, -1)} disabled={i === 0} aria-label={`Subir ${song.title} en la lista`} className={SMALL}>
                ↑
              </button>
              <button
                type="button"
                onClick={() => void move(i, 1)}
                disabled={i === state.songs.length - 1}
                aria-label={`Bajar ${song.title} en la lista`}
                className={SMALL}
              >
                ↓
              </button>
              <DeleteSong title={song.title} onConfirm={() => remove(song)} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function DeleteSong({ title, onConfirm }: { title: string; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} aria-label={`Borrar ${title}`} className={`${SMALL} text-muted`}>
        Borrar
      </button>
    );
  }
  return (
    <span className="flex shrink-0 gap-1">
      <button type="button" onClick={() => void onConfirm()} className={`${SMALL} font-semibold text-danger`}>
        Sí, borrar
      </button>
      <button type="button" onClick={() => setConfirming(false)} className={SMALL}>
        No
      </button>
    </span>
  );
}
