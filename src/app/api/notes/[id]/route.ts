import type { NextRequest } from 'next/server';
import { deleteNote, updateNote } from '@/lib/notes';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { noteIdSchema, sealedNoteUpdateSchema } from '@/lib/validation';

export async function PUT(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const id = noteIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa nota');
    const parsed = sealedNoteUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'La nota tiene que llegar cifrada');
    if (!(await updateNote(supabaseAdmin(), id.data, parsed.data.payload))) return jsonError(404, 'No existe esa nota');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const id = noteIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa nota');
    if (!(await deleteNote(supabaseAdmin(), id.data))) return jsonError(404, 'No existe esa nota');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
