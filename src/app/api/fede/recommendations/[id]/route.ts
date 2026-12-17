import type { NextRequest } from 'next/server';
import { deleteListItem } from '@/lib/lists';
import { handleError, isAdmin, jsonError } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { listItemIdSchema } from '@/lib/validation';

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const id = listItemIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa recomendación');
    const deleted = await deleteListItem(supabaseAdmin(), 'recommendations', id.data);
    if (!deleted) return jsonError(404, 'No existe esa recomendación');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
