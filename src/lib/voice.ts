import { z } from 'zod';
import type { DialogueLine, Speaker } from './types';

// La voz del episodio (SPEC D4) con Gemini TTS, por REST y sin SDK: un fetch alcanza y no suma
// dependencias. Confirmado en la documentación de Google el 19/12/2026
// (aistudio.google.com/docs/speech-generation y /docs/models/gemini-3.8-flash-tts):
// - El modelo del borrador (gemini-2.5-flash-preview-tts) ya no figura entre los soportados.
//   Los actuales son gemini-3.8-flash-tts y gemini-3.8-flash-lite-tts, solo en v1beta.
// - Aoede y Puck siguen entre las 30 voces prearmadas.
// - Un pedido multi-speaker acepta hasta dos voces prearmadas. Con voces propias (voice_…), cada
//   línea va en su propio pedido y los audios se juntan.
// - Sin streaming devuelve un WAV de 24 kHz, mono, 16 bits. El tope de salida es de 16.384 tokens,
//   a 25 por segundo: unos 10 minutos por pedido.
// - La clave va en el header x-goog-api-key, nunca en la dirección: las direcciones terminan en logs.
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const SAMPLE_RATE = 24_000;
/** Un episodio dura unos 5 minutos; el doble ya es un guion roto, y el pedido no da para más. */
export const MAX_EPISODE_SECONDS = 600;
/** Para estimar antes de gastar: el castellano hablado anda por 150 palabras por minuto. */
const WORDS_PER_SECOND = 2.5;
const TIMEOUT_MS = 180_000;
const RETRY_DELAY_MS = 2_000;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export const PREBUILT_VOICES = [
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe',
  'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat',
] as const;

export interface VoiceConfig {
  model: string;
  voices: Record<Speaker, string>;
}

/** Las voces del borrador de la SPEC. Para el acento rioplatense puede hacer falta una de la biblioteca extendida o una diseñada. */
export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  model: 'gemini-3.8-flash-tts',
  voices: { HostA: 'Aoede', HostB: 'Puck' },
};

/**
 * Con `status`, el mensaje trae el texto libre de Google, que puede citar el diálogo: no va al log.
 * Para el log están `status` y `reason`. Sin `status`, el mensaje es fijo.
 */
export class VoiceError extends Error {
  readonly status: number | null;
  /** El estado de Google, como INVALID_ARGUMENT. */
  readonly reason: string | null;
  constructor(message: string, status: number | null = null, reason: string | null = null) {
    super(message);
    this.name = 'VoiceError';
    this.status = status;
    this.reason = reason;
  }
}

// --- WAV ------------------------------------------------------------------------------------------

export interface Wav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcm: Buffer;
  durationSec: number;
}

/** Lee un WAV PCM: recorre los chunks hasta fmt y data, sin suponer un encabezado de 44 bytes. */
export function parseWav(buf: Buffer): Wav {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new VoiceError('El audio no es un WAV');
  }
  let fmt: { channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ') {
      fmt = { channels: buf.readUInt16LE(start + 2), sampleRate: buf.readUInt32LE(start + 4), bitsPerSample: buf.readUInt16LE(start + 14) };
    } else if (id === 'data') {
      if (!fmt) throw new VoiceError('El WAV no trae formato antes de los datos');
      // Con streaming, algunos servidores dejan el tamaño en 0 o en el máximo: tomamos lo que hay.
      const end = size === 0 || start + size > buf.length ? buf.length : start + size;
      const pcm = buf.subarray(start, end);
      const bytesPerSecond = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
      return { ...fmt, pcm, durationSec: pcm.length / bytesPerSecond };
    }
    offset = start + size + (size % 2);
  }
  throw new VoiceError('El WAV no trae datos');
}

/** PCM de 16 bits, mono, a WAV. */
export function pcmToWav(pcm: Buffer, sampleRate = SAMPLE_RATE): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// --- Pedidos ----------------------------------------------------------------------------------------

type Mime = 'audio/wav' | 'audio/l16';

const turn = (line: DialogueLine, withSpeaker: boolean) => ({
  type: 'text',
  text: line.text,
  annotations: [withSpeaker ? { type: 'speech_metadata', speaker: line.speaker } : { type: 'speech_metadata' }],
});

function multiSpeakerBody(dialogue: readonly DialogueLine[], config: VoiceConfig) {
  return {
    model: config.model,
    input: [{ type: 'user_input', content: dialogue.map((l) => turn(l, true)) }],
    response_format: { type: 'audio', mime_type: 'audio/wav' satisfies Mime },
    generation_config: {
      speech_config: {
        speakers: (['HostA', 'HostB'] as const).map((s) => ({ speaker: s, voice: config.voices[s] })),
      },
    },
  };
}

function singleLineBody(line: DialogueLine, config: VoiceConfig) {
  return {
    model: config.model,
    input: [{ type: 'user_input', content: [turn(line, false)] }],
    response_format: { type: 'audio', mime_type: 'audio/l16' satisfies Mime, sample_rate: SAMPLE_RATE },
    generation_config: { speech_config: [{ voice: config.voices[line.speaker] }] },
  };
}

// En REST el audio va en steps[].content[].data, en base64; el último bloque de audio es el que vale.
const interactionSchema = z.object({
  steps: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), data: z.string().optional(), mime_type: z.string().optional() })).optional(),
      }),
    )
    .default([]),
});
const errorSchema = z.object({
  error: z.object({ message: z.string(), status: z.string().regex(/^[A-Z_]{1,40}$/).nullable().catch(null) }),
});

export function extractAudio(json: unknown): Buffer {
  const parsed = interactionSchema.safeParse(json);
  const blocks = parsed.success
    ? parsed.data.steps.filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).filter((c) => c.type === 'audio' && c.data)
    : [];
  const last = blocks.at(-1);
  if (!last?.data) throw new VoiceError('Gemini respondió sin audio');
  return Buffer.from(last.data, 'base64');
}

export interface SynthesizeOptions {
  apiKey: string;
  config?: VoiceConfig;
  fetch?: typeof fetch;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

export interface SynthesizedAudio {
  /** WAV de 24 kHz, mono, 16 bits. */
  wav: Buffer;
  durationSec: number;
  mode: 'multi' | 'per-line';
  requests: number;
}

async function post(body: unknown, opts: Required<Omit<SynthesizeOptions, 'config'>>): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await opts.fetch(`${GEMINI_API_BASE}/interactions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
    } catch (err) {
      if (attempt === 1) {
        opts.log(`  voz: falló la conexión (${err instanceof Error ? err.name : 'error'}); reintento`);
        await opts.sleep(RETRY_DELAY_MS);
        continue;
      }
      throw new VoiceError(`No se pudo llegar a Gemini (${err instanceof Error ? err.name : 'error'})`);
    }
    if (res.ok) {
      const json: unknown = await res.json().catch((err: unknown) => {
        // Solo el nombre: un SyntaxError cita un pedazo de la respuesta.
        throw new VoiceError(`Gemini respondió ${res.status}, pero no se pudo leer la respuesta (${err instanceof Error ? err.name : 'error'})`);
      });
      return extractAudio(json);
    }
    if (attempt === 1 && RETRYABLE.has(res.status)) {
      opts.log(`  voz: Gemini respondió ${res.status}; reintento`);
      await opts.sleep(RETRY_DELAY_MS);
      continue;
    }
    const detail = errorSchema.safeParse(await res.json().catch(() => null));
    const error = detail.success ? detail.data.error : null;
    throw new VoiceError(`Gemini respondió ${res.status}${error ? `: ${error.message}` : ''}`, res.status, error?.status ?? null);
  }
}

const isPrebuilt = (voice: string) => (PREBUILT_VOICES as readonly string[]).includes(voice);

/** Pasa el diálogo a audio. Con las dos voces prearmadas, un solo pedido; si no, uno por línea. */
export async function synthesizeDialogue(dialogue: readonly DialogueLine[], options: SynthesizeOptions): Promise<SynthesizedAudio> {
  const config = options.config ?? DEFAULT_VOICE_CONFIG;
  const opts = {
    apiKey: options.apiKey,
    fetch: options.fetch ?? fetch,
    log: options.log ?? console.log,
    sleep: options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
    timeoutMs: options.timeoutMs ?? TIMEOUT_MS,
  };

  const words = dialogue.reduce((n, l) => n + (l.text.match(/\S+/g)?.length ?? 0), 0);
  const estimate = words / WORDS_PER_SECOND;
  if (estimate > MAX_EPISODE_SECONDS) {
    throw new VoiceError(`El guion daría unos ${Math.round(estimate)} s de audio, más que el tope de ${MAX_EPISODE_SECONDS} s`);
  }

  let pcm: Buffer;
  let mode: SynthesizedAudio['mode'];
  let requests = 0;
  if (isPrebuilt(config.voices.HostA) && isPrebuilt(config.voices.HostB)) {
    mode = 'multi';
    requests = 1;
    const wav = parseWav(await post(multiSpeakerBody(dialogue, config), opts));
    if (wav.sampleRate !== SAMPLE_RATE || wav.channels !== 1 || wav.bitsPerSample !== 16) {
      throw new VoiceError(`WAV inesperado: ${wav.sampleRate} Hz, ${wav.channels} canales, ${wav.bitsPerSample} bits`);
    }
    pcm = wav.pcm;
  } else {
    mode = 'per-line';
    const parts: Buffer[] = [];
    for (const line of dialogue) {
      parts.push(await post(singleLineBody(line, config), opts));
      requests++;
    }
    pcm = Buffer.concat(parts);
  }

  const durationSec = pcm.length / (SAMPLE_RATE * 2);
  if (durationSec > MAX_EPISODE_SECONDS) {
    throw new VoiceError(`El audio dura ${Math.round(durationSec)} s, más que el tope de ${MAX_EPISODE_SECONDS} s`);
  }
  opts.log(`  voz: ${Math.round(durationSec)} s de audio en ${requests} pedido${requests === 1 ? '' : 's'} (${mode})`);
  return { wav: pcmToWav(pcm), durationSec, mode, requests };
}
