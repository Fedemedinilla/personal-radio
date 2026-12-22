import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_URL_SECONDS } from '@/lib/episode-storage';
import { actionsFor, positionStateFor } from '@/lib/media-session';
import { createPlayer, isEngaged, isExpired, showsMiniPlayer, INITIAL_PLAYER_STATE, type PlayerAudio, type Track, type TrackKind } from '@/lib/player';

// Un <audio> de mentira que sigue el orden de la especificación: cambiar src frena sin avisar,
// play() rechazado llega después, y al terminar va «pause» antes que «ended».
class FakeAudio extends EventTarget implements PlayerAudio {
  currentTime = 0;
  duration = NaN;
  paused = true;
  ended = false;
  error: MediaError | null = null;
  readyState = 0;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  rejectWith: string | null = null;
  log: string[] = [];
  private source = '';
  get src() {
    return this.source;
  }
  set src(url: string) {
    this.log.push(`src ${url}`);
    this.source = url;
    this.currentTime = 0;
    this.duration = NaN;
    this.paused = true;
    this.ended = false;
    this.error = null;
    this.readyState = 0;
    this.playbackRate = this.defaultPlaybackRate;
  }
  play(): Promise<void> {
    this.log.push('play');
    if (this.rejectWith) return Promise.reject(Object.assign(new Error(), { name: this.rejectWith }));
    this.paused = false;
    this.emit('play');
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.log.push('pause');
    this.paused = true;
    this.emit('pause');
  }
  emit(type: string) {
    this.dispatchEvent(new Event(type));
  }
  loaded(duration = 100) {
    this.duration = duration;
    this.readyState = 4;
    this.emit('loadedmetadata');
  }
  at(seconds: number) {
    this.currentTime = seconds;
    this.emit('timeupdate');
  }
  finish() {
    this.currentTime = this.duration;
    this.paused = true;
    this.ended = true;
    this.emit('pause');
    this.emit('ended');
  }
  breakDown() {
    this.error = { code: 2 } as MediaError;
    this.emit('error');
    // Chromium además lo pausa solo: no es una pausa de la persona.
    this.paused = true;
    this.emit('pause');
  }
}

const HOUR = 60 * 60 * 1000;
let now = 0;
let version = 1;
const track = (kind: TrackKind, id: string, durationSec: number | null = 100): Track => ({
  kind,
  id,
  title: id,
  artist: 'x',
  album: 'x',
  durationSec,
  url: `${id}?v=${version}`,
  fetchedAt: now,
});
const songs = () => [track('song', 's1'), track('song', 's2'), track('song', 's3')];

let audio: FakeAudio;
let refresh: ReturnType<typeof vi.fn<(kind: TrackKind) => Promise<Track[]>>>;
let onFail: ReturnType<typeof vi.fn<(reason: unknown) => void>>;
let player: ReturnType<typeof createPlayer>;
let detach: () => void;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  now = 0;
  version = 1;
  audio = new FakeAudio();
  refresh = vi.fn(async (kind: TrackKind) => {
    version++;
    return kind === 'song' ? songs() : [track('episode', 'e1'), track('episode', 'e2')];
  });
  onFail = vi.fn<(reason: unknown) => void>();
  player = createPlayer({ refresh, onFail, now: () => now });
  detach = player.attach(audio);
});

describe('una sola pista', () => {
  it('dejar listo el episodio no lo hace sonar', () => {
    player.cueEpisode(track('episode', 'e1'));
    expect(audio.log).toEqual(['src e1?v=1']);
    expect(player.getState()).toMatchObject({ status: 'idle', duration: 100 });
    expect(showsMiniPlayer(player.getState())).toBe(false);
  });

  it('la canción reemplaza al episodio, y el episodio retoma donde quedó', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(42);
    player.playSong(songs(), 's2');
    expect(audio.src).toBe('s2?v=1');
    expect(player.getState().resumeAt).toEqual({ 'episode:e1': 42 });

    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    expect(audio.currentTime).toBe(42);
    expect(player.getState()).toMatchObject({ status: 'playing', time: 42, resumeAt: {}, lastSongId: 's2' });
  });

  it('volver a Radio no toca lo que está a medio escuchar', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(42);
    player.pause();
    audio.log = [];
    version = 2;
    player.cueEpisode(track('episode', 'e1'));
    player.cueEpisode(track('episode', 'e2'));
    expect(audio.log).toEqual([]);
  });

  it('elegir otro episodio frena el que suena; con una canción, la canción sigue', () => {
    player.playEpisode(track('episode', 'e1'));
    player.selectEpisode(track('episode', 'e2'));
    expect(player.getState()).toMatchObject({ status: 'idle', track: { id: 'e2' } });
    expect(audio.paused).toBe(true);

    player.playSong(songs(), 's1');
    player.selectEpisode(track('episode', 'e1'));
    expect(player.getState()).toMatchObject({ status: 'playing', track: { id: 's1' } });
  });
});

describe('la barrita y lo que muestra Radio', () => {
  it('no aparece si la pista tiene sus mandos en pantalla, y sí cuando dejan de estar', () => {
    player.playSong(songs(), 's1');
    player.setOnScreen('song', ['s1', 's2']);
    expect(showsMiniPlayer(player.getState())).toBe(false);
    // Volvió la lista sin la que suena, o vacía porque Storage no firmó.
    player.setOnScreen('song', ['s2']);
    expect(showsMiniPlayer(player.getState())).toBe(true);
    // El episodio en pantalla no tiene los mandos de la canción, aunque compartan id.
    player.setOnScreen('episode', ['s1']);
    expect(showsMiniPlayer(player.getState())).toBe(true);
  });

  it('Radio sigue a lo que está a medio escuchar: sonando, en pausa por la mitad o con error', () => {
    player.playEpisode(track('episode', 'e1'));
    expect(isEngaged(player.getState())).toBe(true);
    player.pause();
    expect(isEngaged(player.getState())).toBe(false);
    audio.loaded();
    audio.at(5);
    expect(isEngaged(player.getState())).toBe(true);
    expect(isEngaged({ ...player.getState(), status: 'error', time: 0 })).toBe(true);
    expect(isEngaged({ ...player.getState(), status: 'ended' })).toBe(false);
  });
});

describe('canciones', () => {
  it('al terminar carga la siguiente y le da play dentro del mismo evento, sobre el mismo audio', () => {
    player.playSong(songs(), 's1');
    audio.loaded();
    audio.log = [];
    audio.finish();
    // Sin esperar nada: iOS con la pantalla bloqueada no deja hacerlo después.
    expect(audio.log).toEqual(['src s2?v=1', 'play']);
    expect(player.getState()).toMatchObject({ status: 'playing', time: 0, track: { id: 's2' } });
  });

  it('la última no da la vuelta', () => {
    player.playSong(songs(), 's3');
    audio.loaded();
    audio.finish();
    expect(player.getState()).toMatchObject({ status: 'ended', track: { id: 's3' } });
    expect(showsMiniPlayer(player.getState())).toBe(false);
    player.next();
    expect(player.getState().track?.id).toBe('s3');
  });

  it('«anterior» reinicia pasados 3 s y si no va a la de antes', () => {
    player.playSong(songs(), 's2');
    audio.loaded();
    audio.at(10);
    player.previous();
    expect(audio.currentTime).toBe(0);
    expect(player.getState().track?.id).toBe('s2');
    player.previous();
    expect(player.getState()).toMatchObject({ status: 'playing', track: { id: 's1' } });
  });

  it('en pausa, «siguiente» cambia sin sonar', () => {
    player.playSong(songs(), 's1');
    audio.loaded();
    player.pause();
    audio.log = [];
    player.next();
    expect(audio.log).toEqual(['src s2?v=1']);
    expect(player.getState().status).toBe('paused');
  });

  it('entre canciones siempre empieza de cero', () => {
    player.playSong(songs(), 's1');
    audio.loaded();
    audio.at(50);
    player.playSong(songs(), 's2');
    player.playSong(songs(), 's1');
    audio.loaded();
    expect(audio.currentTime).toBe(0);
  });
});

describe('velocidad y posición', () => {
  it('la velocidad es del episodio: la canción va a 1x y al volver sigue', () => {
    player.playEpisode(track('episode', 'e1'));
    player.cycleRate();
    expect(audio.playbackRate).toBe(1.25);
    player.playSong(songs(), 's1');
    expect(audio.playbackRate).toBe(1);
    player.playEpisode(track('episode', 'e1'));
    expect(audio.playbackRate).toBe(1.25);
    player.selectEpisode(track('episode', 'e2'));
    expect(player.getState().rate).toBe(1);
  });

  it('mostrar otro episodio no le cambia la velocidad al que quedó por la mitad', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(30);
    player.cycleRate();
    player.pause();
    player.cueEpisode(track('episode', 'e2'));
    expect(audio.playbackRate).toBe(1.25);
    expect(player.getState()).toMatchObject({ rate: 1.25, track: { id: 'e1' } });
  });

  it('saltar no se pasa de los bordes, y antes de los metadatos queda pendiente', () => {
    player.cueEpisode(track('episode', 'e1'));
    player.seekBy(15);
    expect(player.getState().time).toBe(15);
    audio.loaded();
    expect(audio.currentTime).toBe(15);
    player.seekBy(-40);
    expect(audio.currentTime).toBe(0);
    player.seekTo(500);
    expect(audio.currentTime).toBe(100);
    player.seekTo(NaN);
    expect(audio.currentTime).toBe(100);
  });

  it('mover un episodio que no es el actual no toca la canción', () => {
    player.playSong(songs(), 's1');
    player.setResumePoint(track('episode', 'e1'), 30);
    expect(audio.src).toBe('s1?v=1');
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    expect(audio.currentTime).toBe(30);
  });
});

describe('direcciones vencidas', () => {
  it('pausar y darle play con la lista vieja de la pantalla no pisa la cola renovada', async () => {
    const old = songs();
    player.playSong(old, 's1');
    audio.loaded();
    player.pause();
    now = 7 * HOUR;
    player.playSong(old, 's1');
    await settle();
    audio.loaded();
    player.pause();
    player.playSong(old, 's1');
    expect(refresh).toHaveBeenCalledTimes(1);
    audio.finish();
    expect(audio.src).toBe('s2?v=2');
  });

  it('renueva la cola antes de que termine la canción, sin tocar lo que suena', async () => {
    now = 0;
    const old = songs();
    now = 5 * HOUR + 54 * 60 * 1000;
    // Esta todavía sirve, pero la siguiente ya no va a servir cuando termine (dura 100 s).
    player.playSong(old, 's1');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(audio.log).toEqual(['src s1?v=1', 'play']);
    audio.loaded();
    audio.finish();
    expect(audio.src).toBe('s2?v=2');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('si no pudo renovar la cola por adelantado, la canción sigue y no insiste', async () => {
    const old = songs();
    now = 5 * HOUR + 54 * 60 * 1000;
    refresh.mockRejectedValue(new Error('sin red'));
    player.playSong(old, 's1');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(player.getState().status).toBe('playing');
  });

  it('la misma pista se renueva cada vez que vence, no solo la primera', async () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(20);
    for (const hours of [7, 14]) {
      player.pause();
      now = hours * HOUR;
      player.toggle();
      await settle();
      audio.loaded();
    }
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(audio.src).toBe('e1?v=3');
    expect(player.getState()).toMatchObject({ status: 'playing', time: 20 });
  });

  it('si borraron la que seguía, la saltea', async () => {
    player.playSong(songs(), 's1');
    audio.loaded();
    refresh.mockImplementation(async () => [track('song', 's1'), track('song', 's3')]);
    audio.finish();
    audio.breakDown();
    await settle();
    expect(player.getState()).toMatchObject({ status: 'playing', track: { id: 's3' } });
    expect(player.getState().songs.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('si borraron la que suena, sigue y después pasa a la que venía', () => {
    player.playSong(songs(), 's2');
    audio.loaded();
    player.updateSongs([]);
    player.updateSongs([track('song', 's3')]);
    expect(audio.src).toBe('s2?v=1');
    audio.finish();
    expect(player.getState()).toMatchObject({ status: 'playing', track: { id: 's3' } });
  });

  it('si la última termina mientras se renueva, el próximo play empieza de cero', async () => {
    player.playSong(songs(), 's3');
    audio.loaded();
    audio.at(98);
    player.pause();
    now = 7 * HOUR;
    player.toggle();
    audio.finish();
    await settle();
    player.play();
    audio.loaded();
    expect(audio.src).toBe('s3?v=2');
    expect(audio.currentTime).toBe(0);
    expect(player.getState()).toMatchObject({ status: 'playing', time: 0 });
  });

  it('al no poder seguir informa el motivo, para distinguir el acceso vencido de la falta de red', async () => {
    const reason = new Error('Sin acceso');
    refresh.mockRejectedValueOnce(reason);
    player.playEpisode(track('episode', 'e1'));
    audio.breakDown();
    await settle();
    expect(player.getState().status).toBe('error');
    expect(onFail).toHaveBeenCalledExactlyOnceWith(reason);
  });

  it('vence un poco antes de las 6 horas', () => {
    expect(isExpired({ fetchedAt: 0 }, 5 * HOUR)).toBe(false);
    expect(isExpired({ fetchedAt: 0 }, SIGNED_URL_SECONDS * 1000)).toBe(true);
  });

  it('si se corta sonando, pide la lista una vez y sigue en el mismo segundo', async () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(37);
    audio.breakDown();
    await settle();
    audio.loaded();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(audio.src).toBe('e1?v=2');
    expect(audio.currentTime).toBe(37);
    expect(player.getState()).toMatchObject({ status: 'playing', time: 37 });
  });

  it('si con la dirección nueva también falla, avisa y no insiste', async () => {
    player.playEpisode(track('episode', 'e1'));
    audio.breakDown();
    await settle();
    audio.breakDown();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(player.getState().status).toBe('error');
    expect(showsMiniPlayer(player.getState())).toBe(true);
  });

  it('sin conexión avisa, y otro play vuelve a intentar desde el mismo segundo', async () => {
    refresh.mockRejectedValueOnce(new Error('sin red'));
    player.playSong(songs(), 's1');
    audio.loaded();
    audio.at(12);
    audio.breakDown();
    await settle();
    expect(player.getState()).toMatchObject({ status: 'error', time: 12 });
    player.play();
    audio.loaded();
    expect(audio.currentTime).toBe(12);
    expect(player.getState().status).toBe('playing');
  });

  it('al retomar con la dirección vencida da play en el toque y después cambia la dirección', async () => {
    player.playSong(songs(), 's1');
    audio.loaded();
    audio.at(20);
    player.pause();
    now = 7 * HOUR;
    audio.log = [];
    player.toggle();
    expect(audio.log).toEqual(['play']);
    await settle();
    audio.loaded();
    expect(audio.log).toEqual(['play', 'src s1?v=2', 'play']);
    expect(audio.currentTime).toBe(20);
    // La cola también queda con direcciones nuevas.
    expect(player.getState().songs.map((s) => s.url)).toEqual(['s1?v=2', 's2?v=2', 's3?v=2']);
  });

  it('una pausa mientras llega la lista se respeta', async () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(5);
    audio.breakDown();
    player.pause();
    await settle();
    expect(audio.paused).toBe(true);
    expect(player.getState().status).toBe('paused');
  });

  it('si mientras tanto se eligió otra cosa, la lista que llega no la pisa', async () => {
    const queue = songs();
    player.playEpisode(track('episode', 'e1'));
    audio.breakDown();
    player.playSong(queue, 's1');
    await settle();
    expect(player.getState().track?.id).toBe('s1');
    expect(audio.src).toBe('s1?v=1');
  });

  it('un error sin haberle dado play no pide nada ni molesta', async () => {
    player.cueEpisode(track('episode', 'e1'));
    audio.breakDown();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    expect(player.getState().status).toBe('idle');
  });
});

describe('interrupciones', () => {
  it('si el navegador no deja dar play, queda en pausa', async () => {
    audio.rejectWith = 'NotAllowedError';
    player.playEpisode(track('episode', 'e1'));
    await settle();
    expect(player.getState().status).toBe('paused');
  });

  it('una llamada que pausa el audio se refleja', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.pause();
    expect(player.getState().status).toBe('paused');
  });

  it('cerrar la barrita dura hasta el próximo play, y sonando no se cierra', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(8);
    player.dismiss();
    expect(showsMiniPlayer(player.getState())).toBe(true);
    player.pause();
    player.dismiss();
    expect(showsMiniPlayer(player.getState())).toBe(false);
    player.play();
    expect(showsMiniPlayer(player.getState())).toBe(true);
    expect(player.getState().time).toBe(8);
  });

  it('al salir de las pestañas se frena y ya no escucha al audio', () => {
    player.playEpisode(track('episode', 'e1'));
    detach();
    expect(audio.paused).toBe(true);
    expect(player.getState().status).toBe('paused');
    audio.emit('play');
    expect(player.getState().status).toBe('paused');
  });
});

describe('pantalla bloqueada', () => {
  it('el episodio lleva ±15 s y la canción, anterior y siguiente', () => {
    expect(Object.keys(actionsFor('episode', player)).sort()).toEqual(['pause', 'play', 'seekbackward', 'seekforward', 'seekto']);
    expect(Object.keys(actionsFor('song', player)).sort()).toEqual(['nexttrack', 'pause', 'play', 'previoustrack', 'seekto']);
  });

  it('los mandos de la pantalla bloqueada mueven el audio para el lado correcto', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    const press = (action: 'seekbackward' | 'seekforward' | 'seekto', details: Omit<MediaSessionActionDetails, 'action'> = {}) => {
      player.seekTo(40);
      actionsFor('episode', player)[action]?.({ action, ...details });
      return audio.currentTime;
    };
    expect(press('seekbackward')).toBe(25);
    expect(press('seekforward')).toBe(55);
    expect(press('seekbackward', { seekOffset: 10 })).toBe(30);
    expect(press('seekforward', { seekOffset: 10 })).toBe(50);
    expect(press('seekto', { seekTime: 72 })).toBe(72);
  });

  it('la posición siempre va con números válidos', () => {
    const e1 = track('episode', 'e1');
    expect(positionStateFor(INITIAL_PLAYER_STATE)).toBeNull();
    expect(positionStateFor({ track: e1, time: 5, duration: 0, rate: 1 })).toBeNull();
    expect(positionStateFor({ track: e1, time: 5, duration: Infinity, rate: 1 })).toBeNull();
    expect(positionStateFor({ track: e1, time: 101, duration: 100, rate: 1.5 })).toEqual({ duration: 100, position: 100, playbackRate: 1.5 });
    expect(positionStateFor({ track: track('song', 's1'), time: 5, duration: 100, rate: 1.5 })?.playbackRate).toBe(1);
  });
});

describe('la posición en la pantalla bloqueada', () => {
  let session: { metadata: unknown; playbackState: string; setActionHandler: ReturnType<typeof vi.fn>; setPositionState: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    session = { metadata: null, playbackState: 'none', setActionHandler: vi.fn(), setPositionState: vi.fn() };
    vi.stubGlobal('navigator', { mediaSession: session });
    vi.stubGlobal('MediaMetadata', class {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('se informa al cargar, al saltar y al cambiar la velocidad', () => {
    player.playEpisode(track('episode', 'e1', null));
    audio.loaded(80);
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 80, position: 0, playbackRate: 1 });
    player.seekTo(30);
    audio.emit('seeked');
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 80, position: 30, playbackRate: 1 });
    player.cycleRate();
    audio.emit('ratechange');
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 80, position: 30, playbackRate: 1.25 });
    expect(session.playbackState).toBe('playing');
  });

  it('si la red frena el audio, se corrige con la posición real', () => {
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    for (const [event, seconds] of [['waiting', 12], ['playing', 13]] as const) {
      audio.currentTime = seconds;
      audio.emit(event);
      expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, position: seconds, playbackRate: 1 });
    }
  });

  it('una pista sin duración no hereda la posición de la anterior', () => {
    player.playSong([track('song', 's1'), track('song', 's2', null)], 's1');
    audio.loaded();
    audio.finish();
    expect(session.setPositionState).toHaveBeenLastCalledWith(undefined);
    audio.loaded(50);
    session.setPositionState.mockClear();
    detach();
    expect(session.setPositionState).toHaveBeenLastCalledWith(undefined);
    expect(session.playbackState).toBe('none');
  });

  it('si el navegador la rechaza, el audio sigue andando', () => {
    session.setPositionState.mockImplementation(() => {
      throw new TypeError();
    });
    player.playEpisode(track('episode', 'e1'));
    audio.loaded();
    audio.at(3);
    expect(player.getState()).toMatchObject({ status: 'playing', time: 3 });
    expect(audio.paused).toBe(false);
  });
});
