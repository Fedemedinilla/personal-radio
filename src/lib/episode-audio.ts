import type { SupabaseClient } from '@supabase/supabase-js';
import type { AudioDeps } from './episode-pipeline';
import { downloadAsset, uploadEpisodeAudio } from './episode-storage';
import { mixEpisode } from './mix';
import { DEFAULT_VOICE_CONFIG, synthesizeDialogue, type VoiceConfig } from './voice';

// Arma las piezas de audio del pipeline con las reales: Gemini TTS, ffmpeg y el bucket.
// Las voces salen de DEFAULT_VOICE_CONFIG (src/lib/voice.ts): Federico las cambia ahí cuando elija
// las definitivas en AI Studio.
export interface AudioSetup {
  /** GEMINI_API_KEY. Sin ella el episodio sale sin audio. */
  geminiKey: string | undefined;
  db: SupabaseClient;
  log: (line: string) => void;
  config?: VoiceConfig;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export function buildAudioDeps(setup: AudioSetup): AudioDeps | undefined {
  const { geminiKey, db, log } = setup;
  if (!geminiKey) {
    log('Falta GEMINI_API_KEY: el episodio sale sin audio');
    return undefined;
  }
  return {
    synthesize: (dialogue) =>
      synthesizeDialogue(dialogue, {
        apiKey: geminiKey,
        config: setup.config ?? DEFAULT_VOICE_CONFIG,
        log,
        ...(setup.fetch ? { fetch: setup.fetch } : {}),
        ...(setup.sleep ? { sleep: setup.sleep } : {}),
      }),
    async mix(voiceWav) {
      const [intro, outro] = await Promise.all([downloadAsset(db, 'intro'), downloadAsset(db, 'outro')]);
      log(`  intro: ${intro ? 'sí' : 'no hay'}; outro: ${outro ? 'sí' : 'no hay'}`);
      return mixEpisode({ voice: voiceWav, intro, outro });
    },
    upload: (date, audio) => uploadEpisodeAudio(db, date, audio),
  };
}
