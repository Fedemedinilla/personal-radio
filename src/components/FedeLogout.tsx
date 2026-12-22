'use client';

import { useState } from 'react';

/** Cierra la sesión de /fede en este navegador. El acceso al tablero no cambia. */
export function FedeLogout() {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setSending(true);
    setFailed(false);
    try {
      const res = await fetch('/api/fede/login', { method: 'DELETE' });
      if (res.ok) {
        window.location.replace('/fede');
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    }
    setSending(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void logout()}
        disabled={sending}
        className="min-h-11 self-start rounded-full border border-black/15 px-5 text-sm font-semibold hover:bg-black/5 disabled:opacity-40"
      >
        Cerrar sesión
      </button>
      {failed && (
        <p role="alert" className="text-sm text-danger">
          No se pudo cerrar la sesión. Probá de nuevo.
        </p>
      )}
    </div>
  );
}
