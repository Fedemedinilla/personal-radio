import { NOTE_COLORS, type BoardNote, type NoteVault, type SealedNote } from './types';
import { deriveKey, isRightKey, newCode, openNote, sealCheck, sealNote, type NoteKey } from './vault';

// Las notas desde el navegador (SPEC D12): se cifran acá antes de salir y se abren al llegar.
// La clave queda en el localStorage de este teléfono. No la pide ni la recibe ninguna ruta.
const STORED = 'pr-notes-key';

export interface Session extends NoteKey {
  code: string;
}

export type Loaded =
  /** Nadie creó una clave todavía. */
  | { kind: 'new' }
  /** Hay notas, pero este teléfono no tiene su clave. */
  | { kind: 'locked'; vault: NoteVault }
  | { kind: 'open'; session: Session; notes: BoardNote[]; unreadable: number };

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 401) {
    window.location.reload();
    throw new Error('Sin acceso');
  }
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(error?.error ?? 'No se pudo guardar');
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

function storedCode(vaultId: string): string | null {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORED) ?? 'null') as { vaultId?: unknown; code?: unknown } | null;
    return stored?.vaultId === vaultId && typeof stored.code === 'string' ? stored.code : null;
  } catch {
    return null;
  }
}

function store(session: Session) {
  try {
    window.localStorage.setItem(STORED, JSON.stringify({ vaultId: session.vaultId, code: session.code }));
  } catch {
    // Sin localStorage la clave dura lo que la pantalla: la próxima vez la vuelve a pedir.
  }
  // Pide que el teléfono no la borre para hacer lugar. Si dice que no, la clave guardada aparte alcanza.
  void navigator.storage?.persist?.().catch(() => false);
}

function readBody(id: string, body: unknown): BoardNote | null {
  const b = body as Partial<BoardNote> | null;
  const color = NOTE_COLORS.find((c) => c === b?.color);
  if (typeof b?.content !== 'string' || !color) return null;
  return { id, content: b.content, color, status: b.status === 'done' ? 'done' : 'pending' };
}

const sealed = (s: Session, n: BoardNote) => sealNote(s, n.id, { content: n.content, color: n.color, status: n.status });

export async function loadNotes(): Promise<Loaded> {
  const { vault, notes } = await api<{ vault: NoteVault | null; notes: SealedNote[] }>('/api/notes');
  if (!vault) return { kind: 'new' };
  const code = storedCode(vault.id);
  if (!code) return { kind: 'locked', vault };
  const key = await deriveKey(code, vault.id);
  if (!(await isRightKey(key, vault.key_check))) return { kind: 'locked', vault };
  // Una nota dañada no esconde a las demás: se cuenta y se avisa.
  const opened = await Promise.all(notes.map(async (n) => readBody(n.id, await openNote(key, n.id, n.payload).catch(() => null))));
  const readable = opened.filter((n) => n !== null);
  return { kind: 'open', session: { ...key, code }, notes: readable, unreadable: opened.length - readable.length };
}

/** La clave nueva, para mostrarla. No se guarda en ningún lado hasta saveSession. */
export async function newSession(): Promise<Session> {
  const code = newCode();
  return { ...(await deriveKey(code, crypto.randomUUID())), code };
}

export async function saveSession(session: Session): Promise<void> {
  await api('/api/notes/vault', 'POST', { id: session.vaultId, key_check: await sealCheck(session) });
  store(session);
}

/** false si no es la clave de estas notas. */
export async function unlock(vault: NoteVault, code: string): Promise<boolean> {
  const key = await deriveKey(code, vault.id);
  if (!(await isRightKey(key, vault.key_check))) return false;
  store({ ...key, code });
  return true;
}

export async function startOver(vault: NoteVault): Promise<void> {
  await api('/api/notes/vault', 'DELETE', { id: vault.id });
}

export async function addNote(session: Session, content: string, color: BoardNote['color']): Promise<BoardNote> {
  const note: BoardNote = { id: crypto.randomUUID(), content, color, status: 'pending' };
  await api('/api/notes', 'POST', { id: note.id, vault_id: session.vaultId, payload: await sealed(session, note) });
  return note;
}

export async function saveNote(session: Session, note: BoardNote): Promise<void> {
  await api(`/api/notes/${note.id}`, 'PUT', { payload: await sealed(session, note) });
}

export async function removeNote(id: string): Promise<void> {
  await api(`/api/notes/${id}`, 'DELETE');
}
