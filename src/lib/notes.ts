import type { SupabaseClient } from '@supabase/supabase-js';
import type { BoardNote, InboxNote, NewNoteInput, NoteUpdateInput } from './types';

// Todo lo que toca el tablero queda atado a author = 'ella' (CLAUDE.md, regla 3):
// las notas de fede son sorpresa y no se ven antes del episodio.
// También a recipient = 'board': lo que ella manda al buzón «Para Fede» sale del tablero.
const BOARD_AUTHOR = 'ella';
const BOARD_RECIPIENT = 'board';
const BOARD_COLUMNS = 'id, content, color, status, created_at, updated_at';
const INBOX_LIMIT = 100;

export async function listBoardNotes(db: SupabaseClient): Promise<BoardNote[]> {
  const { data, error } = await db
    .from('notes')
    .select(BOARD_COLUMNS)
    .eq('author', BOARD_AUTHOR)
    .eq('recipient', BOARD_RECIPIENT)
    .order('created_at', { ascending: false })
    .returns<BoardNote[]>();
  if (error) throw error;
  return data ?? [];
}

export async function createBoardNote(db: SupabaseClient, input: NewNoteInput): Promise<BoardNote> {
  const { data, error } = await db
    .from('notes')
    .insert({ content: input.content, color: input.color, author: BOARD_AUTHOR })
    .select(BOARD_COLUMNS)
    .single<BoardNote>();
  if (error) throw error;
  return data;
}

/** Devuelve null si la nota no existe o no es de ella. */
export async function updateBoardNote(
  db: SupabaseClient,
  id: string,
  input: NoteUpdateInput,
): Promise<BoardNote | null> {
  const { data, error } = await db
    .from('notes')
    .update(input)
    .eq('id', id)
    .eq('author', BOARD_AUTHOR)
    .eq('recipient', BOARD_RECIPIENT)
    .select(BOARD_COLUMNS)
    .maybeSingle<BoardNote>();
  if (error) throw error;
  return data;
}

/** Devuelve false si la nota no existe o no es de ella. */
export async function deleteBoardNote(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db
    .from('notes')
    .delete()
    .eq('id', id)
    .eq('author', BOARD_AUTHOR)
    .eq('recipient', BOARD_RECIPIENT)
    .select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Buzón «Para Fede»: la nota sale de ella y no vuelve al tablero, así que no se devuelve su texto. */
export async function sendNoteToFede(db: SupabaseClient, content: string): Promise<{ id: string }> {
  const { data, error } = await db
    .from('notes')
    .insert({ content, author: BOARD_AUTHOR, recipient: 'fede' })
    .select('id')
    .single<{ id: string }>();
  if (error) throw error;
  return data;
}

/** Lo que lee Federico en /fede: el buzón, lo más nuevo primero. */
export async function listFedeInbox(db: SupabaseClient): Promise<InboxNote[]> {
  const { data, error } = await db
    .from('notes')
    .select('id, content, created_at')
    .eq('recipient', 'fede')
    .eq('author', BOARD_AUTHOR)
    .order('created_at', { ascending: false })
    .limit(INBOX_LIMIT)
    .returns<InboxNote[]>();
  if (error) throw error;
  return data ?? [];
}
