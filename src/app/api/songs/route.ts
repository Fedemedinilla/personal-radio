import type { NextRequest } from 'next/server';
import { handleError, hasAccess, jsonError } from '@/lib/session';
import { listReadySongs } from '@/lib/songs';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const songs = await listReadySongs(supabaseAdmin());
    // Las direcciones firmadas vencen: nada de caché.
    return Response.json({ songs }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}
