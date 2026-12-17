import type { NextRequest } from 'next/server';
import { createRecommendation, listRecommendations } from '@/lib/lists';
import { handleError, isAdmin, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { newRecommendationSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const recommendations = await listRecommendations(supabaseAdmin());
    return Response.json({ recommendations }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const parsed = newRecommendationSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Recomendación inválida');
    const recommendation = await createRecommendation(supabaseAdmin(), parsed.data);
    return Response.json({ recommendation }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
