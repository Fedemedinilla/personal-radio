import type { NextRequest } from 'next/server';
import { createVault, deleteVault } from '@/lib/notes';
import { handleError, hasAccess, jsonError, readJson } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { newVaultSchema, vaultIdSchema } from '@/lib/validation';

// La clave de las notas (SPEC D12). La clave en sí nunca llega: solo su id y un texto fijo cifrado
// con ella, que sirve para comprobarla.

export async function POST(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = newVaultSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Clave inválida');
    if (!(await createVault(supabaseAdmin(), parsed.data))) return jsonError(409, 'Ya hay una clave. Recargá la app.');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}

/** Empezar de nuevo: borra la clave y todas sus notas. */
export async function DELETE(request: NextRequest) {
  try {
    if (!(await hasAccess(request))) return jsonError(401, 'Sin acceso');
    const parsed = vaultIdSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, 'Clave inválida');
    if (!(await deleteVault(supabaseAdmin(), parsed.data.id))) return jsonError(409, 'La clave de las notas cambió. Recargá la app.');
    return new Response(null, { status: 204 });
  } catch (err) {
    return handleError(err);
  }
}
