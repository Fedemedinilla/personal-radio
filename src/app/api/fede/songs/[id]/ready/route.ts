import type { NextRequest } from 'next/server';
import { handleError, isAdmin, jsonError, readJson } from '@/lib/session';
import { markSongReady } from '@/lib/songs';
import { supabaseAdmin } from '@/lib/supabase';
import { listItemIdSchema, songReadySchema } from '@/lib/validation';

/** Segundo paso de la subida: con el MP3 ya en Storage, la canción pasa a lista. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const id = listItemIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return jsonError(404, 'No existe esa canción');
    const parsed = songReadySchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Duración inválida');
    const result = await markSongReady(supabaseAdmin(), id.data, parsed.data.duration_sec);
    if (result === 'not_found') return jsonError(404, 'No existe esa canción');
    if (result === 'not_uploaded') return jsonError(409, 'Todavía no está el MP3');
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
