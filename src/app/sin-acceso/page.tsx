import { FernFrond } from '@/components/illustrations';
import { SecretForm } from '@/components/SecretForm';

export default function NoAccess() {
  return (
    <main className="safe-area mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6">
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-between overflow-hidden">
        <FernFrond className="-mb-6 -ml-4 h-44 w-auto -scale-x-100 text-moss opacity-60" />
        <FernFrond className="-mb-4 -mr-6 h-56 w-auto text-leaf opacity-40" late />
      </div>
      <div className="relative flex flex-col gap-2">
        <h1 className="font-serif text-3xl font-semibold">Esta radio es privada</h1>
        <p className="text-muted">
          Entrá con el link que te pasaron. Si abriste la app desde la pantalla de inicio y te pide esto, pegá el link
          acá abajo.
        </p>
      </div>
      <div className="relative">
        <SecretForm
          endpoint="/api/access"
          field="key"
          label="Tu link"
          placeholder="Pegá el link completo"
          submitLabel="Entrar"
          redirectTo="/"
        />
      </div>
    </main>
  );
}
