import { describe, expect, it } from 'vitest';
import { RESTART_AFTER_SEC, nextTrack, previousTrack, songDurationLabel, titleFromFileName } from '@/lib/playlist';

describe('playlist', () => {
  it('al terminar pasa a la siguiente, y en la última se queda quieta', () => {
    expect(nextTrack(0, 3)).toBe(1);
    expect(nextTrack(2, 3)).toBeNull();
    expect(nextTrack(0, 0)).toBeNull();
  });

  it('«anterior» vuelve a empezar la canción si ya sonó un rato; si no, va a la de antes', () => {
    expect(previousTrack(2, RESTART_AFTER_SEC + 1)).toEqual({ index: 2, restart: true });
    expect(previousTrack(2, 1)).toEqual({ index: 1, restart: false });
    expect(previousTrack(0, 1)).toEqual({ index: 0, restart: true });
  });

  it('la duración se lee como m:ss, y sin dato no muestra nada', () => {
    expect(songDurationLabel(185)).toBe('3:05');
    expect(songDurationLabel(null)).toBe('');
  });

  it('el título sale del nombre del archivo, sin la extensión ni guiones', () => {
    expect(titleFromFileName('cancion_del_mate-v2.mp3')).toBe('cancion del mate v2');
    expect(titleFromFileName('Atardecer.MP3')).toBe('Atardecer');
    expect(titleFromFileName('  .mp3')).toBe('');
  });
});
