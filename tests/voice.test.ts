import { describe, expect, it } from 'vitest';
import type { DialogueLine } from '@/lib/types';
import {
  DEFAULT_VOICE_CONFIG,
  GEMINI_API_BASE,
  MAX_EPISODE_SECONDS,
  parseWav,
  pcmToWav,
  synthesizeDialogue,
  VoiceError,
} from '@/lib/voice';

const KEY = 'test-gemini-key';
const RATE = 24_000;

/** Un WAV de verdad: 16 bits, mono, 24 kHz, con `seconds` de silencio. */
function wavOf(seconds: number): Buffer {
  return pcmToWav(Buffer.alloc(Math.round(seconds * RATE) * 2), RATE);
}

function audioResponse(audio: Buffer, mime = 'audio/wav') {
  return {
    id: 'int_fake',
    status: 'completed',
    steps: [
      { type: 'user_input', content: [] },
      { type: 'model_output', content: [{ type: 'audio', mime_type: mime, data: audio.toString('base64') }] },
    ],
  };
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeGemini(replies: (Response | (() => Response))[]) {
  const calls: Call[] = [];
  const fetchFake = async (url: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: String(url), headers, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const next = replies.shift();
    if (!next) throw new Error('Gemini falso: no esperaba otra llamada');
    return typeof next === 'function' ? next() : next;
  };
  return { calls, fetch: fetchFake as typeof fetch };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const dialogue: DialogueLine[] = [
  { speaker: 'HostA', text: 'Buen día, arrancamos.' },
  { speaker: 'HostB', text: 'Arrancamos, y con mate.' },
  { speaker: 'HostA', text: 'Primero, el clima.' },
];

const quiet = { log: () => {}, sleep: async () => {} };

describe('parseWav y pcmToWav', () => {
  it('ida y vuelta: el encabezado dice 24 kHz, mono, 16 bits, y la duración sale de los datos', () => {
    const wav = wavOf(2);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    const parsed = parseWav(wav);
    expect(parsed).toMatchObject({ sampleRate: RATE, channels: 1, bitsPerSample: 16 });
    expect(parsed.pcm.length).toBe(2 * RATE * 2);
    expect(parsed.durationSec).toBeCloseTo(2, 5);
  });

  it('un archivo que no es WAV tira', () => {
    expect(() => parseWav(Buffer.from('no soy un wav'))).toThrow(/WAV/);
  });
});

describe('synthesizeDialogue', () => {
  it('con dos voces prearmadas hace un solo pedido multi-speaker, con la clave en el header', async () => {
    const g = fakeGemini([json(audioResponse(wavOf(3)))]);
    const out = await synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet });

    expect(g.calls).toHaveLength(1);
    const [call] = g.calls;
    expect(call?.url).toBe(`${GEMINI_API_BASE}/interactions`);
    expect(call?.url).not.toContain(KEY);
    expect(call?.headers['x-goog-api-key']).toBe(KEY);
    expect(call?.body).toMatchObject({
      model: DEFAULT_VOICE_CONFIG.model,
      response_format: { type: 'audio', mime_type: 'audio/wav' },
      generation_config: {
        speech_config: {
          speakers: [
            { speaker: 'HostA', voice: DEFAULT_VOICE_CONFIG.voices.HostA },
            { speaker: 'HostB', voice: DEFAULT_VOICE_CONFIG.voices.HostB },
          ],
        },
      },
    });
    const input = call?.body.input as { type: string; content: { text: string; annotations: { speaker: string }[] }[] }[];
    expect(input[0]?.type).toBe('user_input');
    expect(input[0]?.content.map((c) => [c.annotations[0]?.speaker, c.text])).toEqual(dialogue.map((l) => [l.speaker, l.text]));

    expect(out.mode).toBe('multi');
    expect(out.durationSec).toBeCloseTo(3, 5);
    expect(parseWav(out.wav).sampleRate).toBe(RATE);
  });

  it('con una voz propia (voice_…) sintetiza cada línea en PCM y las junta en un WAV', async () => {
    const pcm = (s: number) => Buffer.alloc(Math.round(s * RATE) * 2);
    const g = fakeGemini([json(audioResponse(pcm(1), 'audio/l16')), json(audioResponse(pcm(1.5), 'audio/l16')), json(audioResponse(pcm(0.5), 'audio/l16'))]);
    const config = { ...DEFAULT_VOICE_CONFIG, voices: { HostA: 'voice_abc123', HostB: 'Puck' } };
    const out = await synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, config, ...quiet });

    expect(g.calls).toHaveLength(3);
    expect(g.calls.map((c) => (c.body.generation_config as { speech_config: { voice: string }[] }).speech_config[0]?.voice)).toEqual([
      'voice_abc123',
      'Puck',
      'voice_abc123',
    ]);
    expect(g.calls.every((c) => (c.body.response_format as { mime_type: string }).mime_type === 'audio/l16')).toBe(true);
    expect(out.mode).toBe('per-line');
    expect(out.durationSec).toBeCloseTo(3, 5);
  });

  it('un 503 se reintenta una vez; el segundo sale bien', async () => {
    const g = fakeGemini([json({ error: { code: 503, message: 'overloaded' } }, 503), json(audioResponse(wavOf(1)))]);
    const out = await synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet });
    expect(g.calls).toHaveLength(2);
    expect(out.durationSec).toBeCloseTo(1, 5);
  });

  it('un 400 no se reintenta y el error no lleva la clave', async () => {
    const g = fakeGemini([json({ error: { code: 400, message: 'invalid voice' } }, 400)]);
    const err = await synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoiceError);
    expect((err as VoiceError).status).toBe(400);
    expect((err as VoiceError).message).toMatch(/invalid voice/);
    expect((err as VoiceError).message).not.toContain(KEY);
    expect(g.calls).toHaveLength(1);
  });

  it('el estado de Google queda aparte del mensaje, y solo si tiene forma de código', async () => {
    const fail = async (status: string) => {
      const g = fakeGemini([json({ error: { code: 400, message: 'texto libre', status } }, 400)]);
      return synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet }).catch((e: unknown) => e);
    };
    expect(await fail('INVALID_ARGUMENT')).toMatchObject({ status: 400, reason: 'INVALID_ARGUMENT' });
    expect(await fail('Buen día, arrancamos.')).toMatchObject({ status: 400, reason: null });
  });

  it('una respuesta que no es JSON tira un VoiceError que no la cita', async () => {
    const g = fakeGemini([new Response('Buen día, arrancamos.', { status: 200 })]);
    const err = await synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoiceError);
    expect((err as VoiceError).message).toMatch(/no se pudo leer.*SyntaxError/);
    expect((err as VoiceError).message).not.toMatch(/Buen/);
  });

  it('una respuesta sin audio tira', async () => {
    const g = fakeGemini([json({ id: 'x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'hola' }] }] })]);
    await expect(synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet })).rejects.toThrow(/sin audio/);
  });

  it('un guion demasiado largo para la voz corta antes de llamar', async () => {
    const g = fakeGemini([]);
    const long: DialogueLine[] = Array.from({ length: 40 }, (_, i) => ({
      speaker: i % 2 ? 'HostB' : 'HostA',
      text: Array.from({ length: 60 }, () => 'palabra').join(' '),
    }));
    await expect(synthesizeDialogue(long, { apiKey: KEY, fetch: g.fetch, ...quiet })).rejects.toThrow(
      new RegExp(`${MAX_EPISODE_SECONDS}`),
    );
    expect(g.calls).toHaveLength(0);
  });

  it('un audio que dura más que el tope también corta', async () => {
    const g = fakeGemini([json(audioResponse(wavOf(MAX_EPISODE_SECONDS + 1)))]);
    await expect(synthesizeDialogue(dialogue, { apiKey: KEY, fetch: g.fetch, ...quiet })).rejects.toThrow(/dura/);
  });
});
