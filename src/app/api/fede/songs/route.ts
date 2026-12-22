import type { NextRequest } from 'next/server';
import { handleError, isAdmin, jsonError, readJson } from '@/lib/session';
import { createSongUpload, listSongs } from '@/lib/songs';
import { supabaseAdmin } from '@/lib/supabase';
import { newSongSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const songs = await listSongs(supabaseAdmin());
    return Response.json({ songs }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

/** Primer paso de la subida: crea la canción pendiente y devuelve la dirección firmada. */
export async function POST(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const parsed = newSongSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Canción inválida');
    const created = await createSongUpload(supabaseAdmin(), parsed.data);
    return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}
