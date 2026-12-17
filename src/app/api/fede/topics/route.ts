import type { NextRequest } from 'next/server';
import { createTopic, listTopics } from '@/lib/lists';
import { handleError, isAdmin, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { newTopicSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const topics = await listTopics(supabaseAdmin());
    return Response.json({ topics }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return jsonError(401, 'Sin acceso');
    const parsed = newTopicSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Tema inválido');
    const topic = await createTopic(supabaseAdmin(), parsed.data);
    return Response.json({ topic }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
