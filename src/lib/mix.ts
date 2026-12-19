import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// La mezcla del episodio (SPEC D4): intro, voz y outro en ese orden, normalizado con loudnorm y en
// MP3. Usa el ffmpeg del sistema: en Actions se instala con apt. Mono a 96 kbps alcanza para voz y
// pesa unos 3,6 MB cada 5 minutos.
export const LOUDNORM = 'loudnorm=I=-16:TP=-1.5:LRA=11';
export const MIX_SAMPLE_RATE = 44_100;
const BITRATE = '96k';
const TIMEOUT_MS = 5 * 60_000;

export interface MixInput {
  /** La voz, en cualquier formato que lea ffmpeg (el cliente de voz da WAV). */
  voice: Buffer;
  intro?: Buffer | null;
  outro?: Buffer | null;
  ffmpeg?: string;
  ffprobe?: string;
}

export interface MixedAudio {
  audio: Buffer;
  durationSec: number;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr).trim().split('\n').slice(-3).join(' | ');
        reject(new Error(`[mezcla] ${cmd} falló: ${tail || err.message}`));
      } else resolve(String(stdout));
    });
  });
}

export async function mixEpisode(input: MixInput): Promise<MixedAudio> {
  const ffmpeg = input.ffmpeg ?? 'ffmpeg';
  const ffprobe = input.ffprobe ?? 'ffprobe';
  const dir = await mkdtemp(join(tmpdir(), 'episode-mix-'));
  try {
    const parts = [
      ['intro', input.intro],
      ['voice', input.voice],
      ['outro', input.outro],
    ] as const;
    const files: string[] = [];
    for (const [name, audio] of parts) {
      if (!audio) continue;
      const file = join(dir, `${name}.in`);
      await writeFile(file, audio);
      files.push(file);
    }
    // Cada parte se lleva al mismo formato antes de concatenar; loudnorm trabaja a 192 kHz, así
    // que se vuelve a 44,1 kHz al final.
    const prep = files.map((_, i) => `[${i}:a]aresample=${MIX_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=mono[a${i}]`);
    const chain = `${files.map((_, i) => `[a${i}]`).join('')}concat=n=${files.length}:v=0:a=1[c];[c]${LOUDNORM},aresample=${MIX_SAMPLE_RATE}[out]`;
    const out = join(dir, 'episode.mp3');
    await run(ffmpeg, [
      '-hide_banner', '-nostdin', '-y',
      ...files.flatMap((f) => ['-i', f]),
      '-filter_complex', [...prep, chain].join(';'),
      '-map', '[out]',
      '-c:a', 'libmp3lame', '-b:a', BITRATE, '-ar', String(MIX_SAMPLE_RATE), '-ac', '1',
      out,
    ]);
    const probe = await run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', out]);
    const durationSec = Number(probe.trim());
    if (!Number.isFinite(durationSec) || durationSec <= 0) throw new Error('[mezcla] ffprobe no pudo medir la duración');
    return { audio: await readFile(out), durationSec };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
