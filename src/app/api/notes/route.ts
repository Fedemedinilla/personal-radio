import type { NextRequest } from 'next/server';
import { createNote, getVault, listNotes } from '@/lib/notes';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { newSealedNoteSchema } from '@/lib/validation';

// Las notas viajan cifradas (SPEC D12): acá no se pueden leer.

export async function GET(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const db = supabaseAdmin();
    const vault = await getVault(db);
    const notes = vault ? await listNotes(db, vault.id) : [];
    return Response.json({ vault, notes }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = newSealedNoteSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'La nota tiene que llegar cifrada');
    if (!(await createNote(supabaseAdmin(), parsed.data))) return jsonError(409, 'La clave de las notas cambió. Recargá la app.');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
