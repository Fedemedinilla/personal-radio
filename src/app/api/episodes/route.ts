import type { NextRequest } from 'next/server';
import { localDate } from '@/lib/episode-date';
import { listPublishedEpisodes } from '@/lib/episodes';
import { handleError, hasAccess, jsonError } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const episodes = await listPublishedEpisodes(supabaseAdmin(), localDate(new Date()));
    // Las direcciones firmadas vencen: nada de caché.
    return Response.json({ episodes }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}
