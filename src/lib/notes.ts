import type { SupabaseClient } from '@supabase/supabase-js';
import type { BoardNote, NewNoteInput, NoteUpdateInput } from './types';

// Todo lo que toca el tablero queda atado a author = 'ella' (CLAUDE.md, regla 3):
// las notas de fede son sorpresa y no se ven antes del episodio.
// También a recipient = 'board': el buzón «Para Fede» se sacó, pero la columna sigue en la base.
const BOARD_AUTHOR = 'ella';
const BOARD_RECIPIENT = 'board';
const BOARD_COLUMNS = 'id, content, color, status, created_at, updated_at';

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
