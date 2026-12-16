import type { NextRequest } from 'next/server';
import { createBoardNote, listBoardNotes, sendNoteToFede } from '@/lib/notes';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { newNoteSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const notes = await listBoardNotes(supabaseAdmin());
    return Response.json({ notes }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = newNoteSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'La nota tiene que tener entre 1 y 500 caracteres y un color válido');
    if (parsed.data.forFede) {
      // Va al buzón de Federico: no vuelve al tablero, así que no se devuelve la nota.
      await sendNoteToFede(supabaseAdmin(), parsed.data.content);
      return Response.json({ sent: true }, { status: 201 });
    }
    const note = await createBoardNote(supabaseAdmin(), parsed.data);
    return Response.json({ note }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
