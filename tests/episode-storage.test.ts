import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { AUDIO_BUCKET, downloadAsset, episodeAudioPath, signedAudioUrl, uploadEpisodeAudio } from '@/lib/episode-storage';

interface Upload {
  bucket: string;
  path: string;
  size: number;
  options: Record<string, unknown>;
}

function fakeStorage(files: Record<string, Buffer> = {}, fail: Partial<Record<'upload' | 'download' | 'sign', string>> = {}) {
  const uploads: Upload[] = [];
  const signed: { path: string; expiresIn: number }[] = [];
  const client = {
    storage: {
      from(bucket: string) {
        return {
          async upload(path: string, body: Buffer, options: Record<string, unknown>) {
            if (fail.upload) return { data: null, error: { message: fail.upload } };
            uploads.push({ bucket, path, size: body.length, options });
            return { data: { path }, error: null };
          },
          async download(path: string) {
            if (fail.download) return { data: null, error: { message: fail.download, status: 500 } };
            const f = files[`${bucket}/${path}`];
            if (!f) return { data: null, error: { message: 'Object not found', statusCode: '404', status: 400 } };
            return { data: new Blob([new Uint8Array(f)]), error: null };
          },
          async createSignedUrl(path: string, expiresIn: number) {
            if (fail.sign) return { data: null, error: { message: fail.sign } };
            signed.push({ path, expiresIn });
            return { data: { signedUrl: `https://storage.invalid/${bucket}/${path}?token=t` }, error: null };
          },
        };
      },
    },
  };
  return { client: client as unknown as SupabaseClient, uploads, signed };
}

describe('episode-storage', () => {
  it('sube el MP3 del episodio al bucket privado, con su fecha y reemplazando si ya estaba', async () => {
    const s = fakeStorage();
    const path = await uploadEpisodeAudio(s.client, '2027-01-18', Buffer.alloc(1000));
    expect(path).toBe(episodeAudioPath('2027-01-18'));
    expect(path).toBe('episodes/2027-01-18.mp3');
    expect(s.uploads).toEqual([
      { bucket: AUDIO_BUCKET, path, size: 1000, options: { contentType: 'audio/mpeg', upsert: true, cacheControl: '3600' } },
    ]);
    expect(AUDIO_BUCKET).toBe('episodes-audio');
  });

  it('una subida que falla tira', async () => {
    const s = fakeStorage({}, { upload: 'boom' });
    await expect(uploadEpisodeAudio(s.client, '2027-01-18', Buffer.alloc(1))).rejects.toThrow(/boom/);
  });

  it('la intro que no existe da null; la que existe vuelve entera', async () => {
    const s = fakeStorage({ 'episodes-audio/assets/intro.mp3': Buffer.from('intro') });
    expect((await downloadAsset(s.client, 'intro'))?.toString()).toBe('intro');
    expect(await downloadAsset(s.client, 'outro')).toBeNull();
  });

  it('un error que no es «no existe» tira, para no sacar un episodio sin intro por un corte', async () => {
    const s = fakeStorage({}, { download: 'timeout' });
    await expect(downloadAsset(s.client, 'intro')).rejects.toThrow(/timeout/);
  });

  it('firma la dirección del audio por un rato, nunca la deja pública', async () => {
    const s = fakeStorage();
    expect(await signedAudioUrl(s.client, 'episodes/2027-01-18.mp3')).toBe('https://storage.invalid/episodes-audio/episodes/2027-01-18.mp3?token=t');
    expect(s.signed).toEqual([{ path: 'episodes/2027-01-18.mp3', expiresIn: 6 * 60 * 60 }]);
    const broken = fakeStorage({}, { sign: 'nope' });
    expect(await signedAudioUrl(broken.client, 'x.mp3')).toBeNull();
  });
});
