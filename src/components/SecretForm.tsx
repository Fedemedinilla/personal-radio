'use client';

import { useState, type FormEvent } from 'react';

interface Props {
  endpoint: string;
  field: 'key' | 'pin';
  label: string;
  placeholder: string;
  submitLabel: string;
  redirectTo: string;
  numeric?: boolean;
}

/** Formulario de un solo campo para el link de acceso o el PIN. */
export function SecretForm({ endpoint, field, label, placeholder, submitLabel, redirectTo, numeric }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value.trim() }),
      });
      if (res.ok) {
        window.location.replace(redirectTo);
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? 'No funcionó. Probá de nuevo.');
      setValue('');
    } catch {
      setError('Sin conexión. Probá de nuevo.');
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-3">
      <label htmlFor={field} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={field}
        name={field}
        type={numeric ? 'password' : 'text'}
        inputMode={numeric ? 'numeric' : 'url'}
        pattern={numeric ? '[0-9]{4}' : undefined}
        maxLength={numeric ? 4 : 2048}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="min-h-12 rounded-xl border border-black/10 bg-white px-4 outline-none focus:border-leaf"
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!value.trim() || sending}
        className="min-h-12 rounded-full bg-leaf px-5 font-semibold text-paper hover:bg-leaf-deep active:bg-leaf-deep disabled:opacity-40"
      >
        {sending ? 'Revisando…' : submitLabel}
      </button>
    </form>
  );
}
