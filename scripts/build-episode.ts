// Arma el episodio de la próxima fecha (SPEC D2). Lo corre GitHub Actions la noche anterior.
//   npx tsx scripts/build-episode.ts [--date YYYY-MM-DD | --scheduled] [--force]
// --scheduled lo pone el horario del workflow: la fecha es la de esa noche aunque GitHub se atrase.
// Lee NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY y GEMINI_API_KEY del entorno
// (sin la de Gemini, el episodio sale sin audio): las claves
// viven en los Secrets de GitHub, nunca en el repo. El log no lleva nada personal: los logs de
// Actions de un repo público se ven.
import { createClaudeClient, createGateway, jsonLinesLog, systemClock } from '@fedemedinilla/claude-gateway';
import { createClient } from '@supabase/supabase-js';
import { buildAudioDeps } from '@/lib/episode-audio';
import { wikipediaDocumentaries } from '@/lib/documentary';
import { EPISODE_TIMEZONE, scheduledEpisodeDate } from '@/lib/episode-date';
import { describeError, runEpisode, type EpisodeOptions } from '@/lib/episode-pipeline';
import { createLedgerStores } from '@/lib/ledger';
import { fetchOnThisDay } from '@/lib/onthisday';
import { wikidataPremieres } from '@/lib/premieres';
import { fetchWeather } from '@/lib/weather';
import { fetchArticle } from '@/lib/wikipedia';

const CLAUDE_TIMEOUT_MS = 120_000;

function parseArgs(argv: readonly string[], now: Date): EpisodeOptions {
  const opts: EpisodeOptions = {};
  let scheduled = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') opts.force = true;
    else if (arg === '--scheduled') scheduled = true;
    else if (arg === '--date') {
      const value = argv[++i];
      // workflow_dispatch manda la fecha vacía cuando nadie la carga.
      if (value) opts.date = value;
    } else throw new Error(`Argumento desconocido: ${arg}`);
  }
  if (scheduled) {
    if (opts.date) throw new Error('--scheduled no va con --date');
    opts.date = scheduledEpisodeDate(now);
  }
  return opts;
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2), new Date());
  const db = createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const gateway = createGateway({
    client: createClaudeClient({ apiKey: env('ANTHROPIC_API_KEY'), timeoutMs: CLAUDE_TIMEOUT_MS }),
    clock: systemClock,
    ...createLedgerStores(db),
    notices: jsonLinesLog('gateway'),
    failures: jsonLinesLog('gateway'),
    timeZone: EPISODE_TIMEZONE,
    timeoutMs: CLAUDE_TIMEOUT_MS,
  });
  const log = (line: string) => console.log(line);
  const result = await runEpisode(
    {
      db,
      gateway,
      audio: buildAudioDeps({ geminiKey: process.env.GEMINI_API_KEY, db, log }),
      weather: (date) => fetchWeather(date, fetch, log),
      article: (topic) => fetchArticle(topic, fetch, log),
      onThisDay: (date) => fetchOnThisDay(date, fetch, log),
      documentaries: wikipediaDocumentaries(),
      premieres: wikidataPremieres(),
      now: () => new Date(),
      log,
    },
    opts,
  );
  log(result.status === 'published' ? `Listo: episodio ${result.date} publicado.` : `Nada que hacer para ${result.date}.`);
}

main().catch((err: unknown) => {
  // El log es público: describeError deja el paso, el código y el estado.
  console.error(describeError(err));
  process.exitCode = 1;
});
