import type { NextRequest } from 'next/server';
import { handleError, isAdmin, jsonError, readJson } from '@/lib/session';
import { reorderSongs } from '@/lib/songs';
import { supabaseAdmin } from '@/lib/supabase';
import { songOrderSchema } from '@/lib/validation';

export async function PUT(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const parsed = songOrderSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Orden inválido');
    await reorderSongs(supabaseAdmin(), parsed.data.ids);
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
