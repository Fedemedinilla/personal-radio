import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  createBoardNote,
  deleteBoardNote,
  listBoardNotes,
  listFedeInbox,
  sendNoteToFede,
  updateBoardNote,
} from '@/lib/notes';

// Doble del query builder de supabase-js: anota cada llamada y devuelve `result` al final.
type Call = [method: string, ...args: unknown[]];

function fakeDb(result: { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['from', 'select', 'insert', 'update', 'delete', 'eq', 'order', 'returns', 'limit']) {
    builder[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return builder;
    };
  }
  for (const m of ['single', 'maybeSingle']) {
    builder[m] = () => {
      calls.push([m]);
      return Promise.resolve(result);
    };
  }
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return { db: builder as unknown as SupabaseClient, calls };
}

const has = (calls: Call[], ...expected: unknown[]) =>
  calls.some((c) => JSON.stringify(c) === JSON.stringify(expected));

describe('notas del tablero', () => {
  it('GET filtra author = ella y no expone el autor', async () => {
    const { db, calls } = fakeDb({ data: [], error: null });
    await listBoardNotes(db);
    expect(has(calls, 'from', 'notes')).toBe(true);
    expect(has(calls, 'eq', 'author', 'ella')).toBe(true);
    const select = calls.find((c) => c[0] === 'select');
    expect(String(select?.[1])).not.toContain('author');
  });

  it('crear fuerza author = ella', async () => {
    const { db, calls } = fakeDb({ data: { id: '1' }, error: null });
    await createBoardNote(db, { content: 'hola', color: 'sky' });
    expect(has(calls, 'insert', { content: 'hola', color: 'sky', author: 'ella' })).toBe(true);
  });

  it('editar y borrar solo tocan notas de ella', async () => {
    const upd = fakeDb({ data: null, error: null });
    expect(await updateBoardNote(upd.db, 'id-1', { status: 'done' })).toBeNull();
    expect(has(upd.calls, 'eq', 'author', 'ella')).toBe(true);
    expect(has(upd.calls, 'eq', 'id', 'id-1')).toBe(true);

    const del = fakeDb({ data: [], error: null });
    expect(await deleteBoardNote(del.db, 'id-2')).toBe(false);
    expect(has(del.calls, 'eq', 'author', 'ella')).toBe(true);
  });

  it('propaga el error de la base', async () => {
    const { db } = fakeDb({ data: null, error: new Error('caída') });
    await expect(listBoardNotes(db)).rejects.toThrow('caída');
  });

  it('el tablero muestra, edita y borra solo las notas que no son del buzón', async () => {
    const list = fakeDb({ data: [], error: null });
    await listBoardNotes(list.db);
    expect(has(list.calls, 'eq', 'recipient', 'board')).toBe(true);

    const upd = fakeDb({ data: null, error: null });
    await updateBoardNote(upd.db, 'id-1', { status: 'done' });
    expect(has(upd.calls, 'eq', 'recipient', 'board')).toBe(true);

    const del = fakeDb({ data: [], error: null });
    await deleteBoardNote(del.db, 'id-2');
    expect(has(del.calls, 'eq', 'recipient', 'board')).toBe(true);
  });

  it('crear una nota del tablero la manda al tablero', async () => {
    const { db, calls } = fakeDb({ data: { id: '1' }, error: null });
    await createBoardNote(db, { content: 'hola', color: 'sky', forFede: false });
    expect(has(calls, 'insert', { content: 'hola', color: 'sky', author: 'ella' })).toBe(true);
  });
});

describe('buzón Para Fede', () => {
  it('mandar al buzón fuerza author = ella y recipient = fede, y no devuelve el texto', async () => {
    const { db, calls } = fakeDb({ data: { id: '9' }, error: null });
    expect(await sendNoteToFede(db, 'gracias por el mate')).toEqual({ id: '9' });
    expect(has(calls, 'insert', { content: 'gracias por el mate', author: 'ella', recipient: 'fede' })).toBe(true);
    expect(has(calls, 'select', 'id')).toBe(true);
  });

  it('el panel de Fede lee solo el buzón, lo más nuevo primero', async () => {
    const { db, calls } = fakeDb({ data: [], error: null });
    await listFedeInbox(db);
    expect(has(calls, 'eq', 'recipient', 'fede')).toBe(true);
    expect(has(calls, 'eq', 'author', 'ella')).toBe(true);
    expect(has(calls, 'order', 'created_at', { ascending: false })).toBe(true);
  });
});
