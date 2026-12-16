export default function AdminHome() {
  return (
    <main className="safe-area mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4">
      <h1 className="font-serif text-3xl font-semibold">Panel de Fede</h1>
      <p className="text-muted">Entraste con el PIN. El Día 2 suma acá:</p>
      <ul className="list-disc pl-6 leading-relaxed">
        <li>notas secretas para el cierre del episodio;</li>
        <li>temas y recomendaciones;</li>
        <li>el interruptor del calendario y el contexto personal;</li>
        <li>los últimos episodios y el botón «Generar episodio ahora».</li>
      </ul>
    </main>
  );
}
