import type { NextRequest } from 'next/server';
import { optionalServerEnv } from '@/lib/env';
import { deletePushSubscription, savePushSubscription } from '@/lib/push-subscriptions';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '@/lib/validation';

/** La clave pública para suscribirse. Sin ella cargada en Vercel es null y la app no ofrece el aviso. */
export async function GET(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const publicKey = optionalServerEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
    return Response.json({ publicKey }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = pushSubscriptionSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Suscripción inválida');
    const saved = await savePushSubscription(supabaseAdmin(), parsed.data);
    if (!saved) return jsonError(409, 'Ya hay demasiados teléfonos con el aviso');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = pushUnsubscribeSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Suscripción inválida');
    await deletePushSubscription(supabaseAdmin(), parsed.data.endpoint);
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
