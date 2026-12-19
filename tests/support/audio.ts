import { execFileSync, spawnSync } from 'node:child_process';

/** PCM de 16 bits a WAV, para armar audios de prueba sin depender del cliente de voz. */
export function wavFromPcm(pcm: Buffer, sampleRate: number, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Un tono con algo de vaivén, para que loudnorm tenga qué medir. */
export function toneWav(seconds: number, { sampleRate = 24_000, channels = 1, amplitude = 0.03 } = {}): Buffer {
  const frames = Math.round(seconds * sampleRate);
  const pcm = Buffer.alloc(frames * channels * 2);
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const v = Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t)) * amplitude;
    for (let c = 0; c < channels; c++) pcm.writeInt16LE(Math.round(v * 32767), (i * channels + c) * 2);
  }
  return wavFromPcm(pcm, sampleRate, channels);
}

/** Sonoridad integrada en LUFS y duración en segundos, medidas con ffmpeg y ffprobe. */
export function measure(file: string): { lufs: number; durationSec: number; codec: string; sampleRate: number } {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const summary = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  ) as { format: { duration: string }; streams: { codec_name: string; sample_rate: string }[] };
  return {
    lufs,
    durationSec: Number(probe.format.duration),
    codec: probe.streams[0]?.codec_name ?? '',
    sampleRate: Number(probe.streams[0]?.sample_rate),
  };
}
