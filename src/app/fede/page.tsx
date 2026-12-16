import { FedeInbox } from '@/components/FedeInbox';

export default function AdminHome() {
  return (
    <main className="safe-area mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6">
      <h1 className="font-serif text-3xl font-semibold">Panel de Fede</h1>
      <FedeInbox />
      <section className="flex flex-col gap-2">
        <p className="text-muted">Con la etapa 2 se suman acá:</p>
        <ul className="list-disc pl-6 leading-relaxed">
          <li>notas secretas para el cierre del episodio;</li>
          <li>temas y recomendaciones;</li>
          <li>el interruptor del calendario y el contexto personal;</li>
          <li>los últimos episodios y el botón «Generar episodio ahora».</li>
        </ul>
      </section>
    </main>
  );
}
