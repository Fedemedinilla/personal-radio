import { SecretForm } from '@/components/SecretForm';

export default function NoAccess() {
  return (
    <main className="safe-area mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-3xl font-semibold">Esta radio es privada</h1>
        <p className="text-muted">
          Entrá con el link que te pasaron. Si abriste la app desde la pantalla de inicio y te pide esto, pegá el link
          acá abajo.
        </p>
      </div>
      <SecretForm
        endpoint="/api/access"
        field="key"
        label="Tu link"
        placeholder="Pegá el link completo"
        submitLabel="Entrar"
        redirectTo="/"
      />
    </main>
  );
}
