import type { NextRequest } from 'next/server';
import { listFedeInbox } from '@/lib/notes';
import { handleError, isAdmin, jsonError } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';

// Buzón «Para Fede»: solo con la sesión de admin (el PIN de /fede).
export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const notes = await listFedeInbox(supabaseAdmin());
    return Response.json({ notes }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}
