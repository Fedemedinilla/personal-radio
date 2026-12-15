import type { NextRequest } from 'next/server';
import { deleteBoardNote, updateBoardNote } from '@/lib/notes';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { noteIdSchema, noteUpdateSchema } from '@/lib/validation';

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const id = noteIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa nota');
    const parsed = noteUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Cambio inválido');
    const note = await updateBoardNote(supabaseAdmin(), id.data, parsed.data);
    if (!note) return jsonError(404, 'No existe esa nota');
    return Response.json({ note });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const id = noteIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa nota');
    const deleted = await deleteBoardNote(supabaseAdmin(), id.data);
    if (!deleted) return jsonError(404, 'No existe esa nota');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
