import { SecretForm } from '@/components/SecretForm';

export default function AdminLogin() {
  return (
    <main className="safe-area mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6">
      <h1 className="font-serif text-3xl font-semibold">Panel de Fede</h1>
      <SecretForm
        endpoint="/api/fede/login"
        field="pin"
        label="PIN"
        placeholder="4 números"
        submitLabel="Entrar"
        redirectTo="/fede"
        numeric
      />
      <p className="text-sm text-muted">
        Tenés 5 intentos por hora. En un navegador nuevo, abrí antes el link de invitación.
      </p>
    </main>
  );
}
