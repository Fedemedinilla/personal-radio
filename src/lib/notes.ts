import type { SupabaseClient } from '@supabase/supabase-js';
import type { NewSealedNoteInput, NewVaultInput, NoteVault, SealedNote } from './types';

// Las notas de ella llegan cifradas desde su teléfono (SPEC D12, src/lib/vault.ts). El servidor las
// guarda y las devuelve sin poder leerlas. La tabla `notes` quedó solo para la sorpresa de fede.

export async function getVault(db: SupabaseClient): Promise<NoteVault | null> {
  const { data, error } = await db.from('note_vault').select('id, key_check').maybeSingle();
  if (error) throw error;
  return data as NoteVault | null;
}

/** false si ya hay una clave: no se pisa, porque las notas viejas no se podrían abrir más. */
export async function createVault(db: SupabaseClient, input: NewVaultInput): Promise<boolean> {
  const { error } = await db.from('note_vault').insert({ id: input.id, key_check: input.key_check });
  if (error?.code === '23505') return false;
  if (error) throw error;
  return true;
}

/** Borra la clave y, en cascada, todas sus notas. false si no es la que está. */
export async function deleteVault(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db.from('note_vault').delete().eq('id', id).select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function listNotes(db: SupabaseClient, vaultId: string): Promise<SealedNote[]> {
  const { data, error } = await db
    .from('private_notes')
    .select('id, payload')
    .eq('vault_id', vaultId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SealedNote[];
}

/** false si la clave ya no existe (se empezó de nuevo desde otro teléfono) o si el id está repetido. */
export async function createNote(db: SupabaseClient, input: NewSealedNoteInput): Promise<boolean> {
  const { error } = await db
    .from('private_notes')
    .insert({ id: input.id, vault_id: input.vault_id, payload: input.payload });
  if (error?.code === '23503' || error?.code === '23505') return false;
  if (error) throw error;
  return true;
}

export async function updateNote(db: SupabaseClient, id: string, payload: string): Promise<boolean> {
  const { data, error } = await db.from('private_notes').update({ payload }).eq('id', id).select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function deleteNote(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db.from('private_notes').delete().eq('id', id).select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}
