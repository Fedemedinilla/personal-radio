import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LOUDNORM, MIX_SAMPLE_RATE, mixEpisode } from '@/lib/mix';
import { measure, toneWav } from './support/audio';

// Con ffmpeg de verdad: es lo que corre en Actions. CI lo instala en el job app.
const dir = mkdtempSync(join(tmpdir(), 'mix-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function save(name: string, audio: Buffer): string {
  const file = join(dir, name);
  writeFileSync(file, audio);
  return file;
}

describe('mixEpisode', () => {
  it('sin intro ni outro: un MP3 con la voz sola, normalizado a -16 LUFS', async () => {
    const out = await mixEpisode({ voice: toneWav(6) });
    const m = measure(save('solo.mp3', out.audio));
    expect(m.codec).toBe('mp3');
    expect(m.sampleRate).toBe(MIX_SAMPLE_RATE);
    expect(m.durationSec).toBeGreaterThan(5.8);
    expect(m.durationSec).toBeLessThan(6.3);
    expect(out.durationSec).toBeCloseTo(m.durationSec, 0);
    // El tono entra a unos -33 LUFS: si no hubiera loudnorm, quedaría ahí.
    expect(m.lufs).toBeGreaterThan(-17.5);
    expect(m.lufs).toBeLessThan(-14.5);
    expect(LOUDNORM).toBe('loudnorm=I=-16:TP=-1.5:LRA=11');
  });

  it('con intro y outro en otro formato (44,1 kHz estéreo), los suma antes y después', async () => {
    const intro = toneWav(2, { sampleRate: 44_100, channels: 2, amplitude: 0.2 });
    const outro = toneWav(1.5, { sampleRate: 44_100, channels: 2, amplitude: 0.2 });
    const out = await mixEpisode({ voice: toneWav(6), intro, outro });
    const m = measure(save('completo.mp3', out.audio));
    expect(m.durationSec).toBeGreaterThan(9.3);
    expect(m.durationSec).toBeLessThan(9.8);
  });

  it('un audio roto tira con el final del error de ffmpeg', async () => {
    await expect(mixEpisode({ voice: Buffer.from('esto no es audio') })).rejects.toThrow(/ffmpeg/);
  });
});
