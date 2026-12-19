import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { buildAudioDeps } from '@/lib/episode-audio';
import { AUDIO_BUCKET } from '@/lib/episode-storage';
import type { DialogueLine } from '@/lib/types';
import { DEFAULT_VOICE_CONFIG } from '@/lib/voice';
import { toneWav } from './support/audio';

// Las piezas reales juntas: el cliente de voz contra un Gemini falso, ffmpeg de verdad y un
// Storage falso. Es lo mismo que arma scripts/build-episode.ts.
function fakeStorage(files: Record<string, Buffer> = {}) {
  const uploads: { bucket: string; path: string; body: Buffer }[] = [];
  const client = {
    storage: {
      from(bucket: string) {
        return {
          async upload(path: string, body: Buffer) {
            uploads.push({ bucket, path, body });
            return { data: { path }, error: null };
          },
          async download(path: string) {
            const f = files[path];
            if (!f) return { data: null, error: { message: 'Object not found', statusCode: '404' } };
            return { data: new Blob([new Uint8Array(f)]), error: null };
          },
        };
      },
    },
  };
  return { client: client as unknown as SupabaseClient, uploads };
}

function fakeGemini(seconds: number) {
  const bodies: Record<string, unknown>[] = [];
  const fetchFake = async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    const data = toneWav(seconds).toString('base64');
    return new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data }] }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { bodies, fetch: fetchFake as typeof fetch };
}

const dialogue: DialogueLine[] = [
  { speaker: 'HostA', text: 'Buen día.' },
  { speaker: 'HostB', text: 'Buen día, che.' },
];

describe('buildAudioDeps', () => {
  it('sin clave de Gemini no arma nada y lo dice', () => {
    const lines: string[] = [];
    expect(buildAudioDeps({ geminiKey: undefined, db: fakeStorage().client, log: (l) => lines.push(l) })).toBeUndefined();
    expect(lines.join('\n')).toMatch(/GEMINI_API_KEY/);
  });

  it('con clave: voz con las voces de la constante, mezcla con intro y sube el MP3', async () => {
    const storage = fakeStorage({ 'assets/intro.mp3': toneWav(1, { sampleRate: 44_100, channels: 2, amplitude: 0.2 }) });
    const gemini = fakeGemini(3);
    const audio = buildAudioDeps({ geminiKey: 'test-key', db: storage.client, fetch: gemini.fetch, log: () => {}, sleep: async () => {} });
    expect(audio).toBeDefined();
    if (!audio) return;

    const voice = await audio.synthesize(dialogue);
    expect(voice.durationSec).toBeCloseTo(3, 5);
    expect(gemini.bodies[0]).toMatchObject({ model: DEFAULT_VOICE_CONFIG.model });

    const mixed = await audio.mix(voice.wav);
    // La intro de 1 s va antes de la voz; la outro no está y no frena nada.
    expect(mixed.durationSec).toBeGreaterThan(3.8);
    expect(mixed.durationSec).toBeLessThan(4.3);

    const path = await audio.upload('2027-01-18', mixed.audio);
    expect(path).toBe('episodes/2027-01-18.mp3');
    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]?.bucket).toBe(AUDIO_BUCKET);
    expect(storage.uploads[0]?.body.subarray(0, 3).toString('latin1')).toMatch(/^(ID3|\xff)/);
  });
});
