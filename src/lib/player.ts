import { SIGNED_URL_SECONDS } from './episode-storage';
import { clearMediaSession, showInMediaSession, syncMediaSession } from './media-session';
import { nextTrack, previousTrack } from './playlist';
import { clampSeek, episodeDateLabel, nextSpeed } from './radio';
import type { EpisodeView, SongView } from './types';

// El reproductor único de la app (voz-1). Maneja el <audio> que vive en el layout de las pestañas y
// no depende de React: las vistas, la barrita, la pantalla bloqueada y, más adelante, la voz usan
// los mismos mandos. Hay una sola pista actual, así nunca suenan dos cosas.

export type TrackKind = 'episode' | 'song';

export interface Track {
  kind: TrackKind;
  id: string;
  title: string;
  /** Segunda y tercera línea de la pantalla bloqueada. */
  artist: string;
  album: string;
  durationSec: number | null;
  /** Dirección firmada: vence a las SIGNED_URL_SECONDS de fetchedAt. */
  url: string;
  fetchedAt: number;
}

/** idle: cargada sin haberle dado play. ended: terminó y no hay otra. error: no se pudo seguir. */
export type PlayerStatus = 'idle' | 'playing' | 'paused' | 'ended' | 'error';

export interface PlayerState {
  track: Track | null;
  /** Las canciones, en orden. Un episodio no lleva cola. */
  songs: readonly Track[];
  /** La última canción que se tocó: queda marcada en la lista aunque ahora suene el episodio. */
  lastSongId: string | null;
  status: PlayerStatus;
  time: number;
  duration: number;
  /** La velocidad del episodio. Las canciones van siempre a 1x. */
  rate: number;
  /** Dónde quedó lo que se dejó por la mitad para escuchar otra cosa, por trackKey. */
  resumeAt: Readonly<Record<string, number>>;
  /** Cerró la barrita. Vuelve a aparecer con el próximo play. */
  dismissed: boolean;
  /** Los ids que ahora tienen sus mandos en pantalla, en Radio. */
  onScreen: Readonly<Record<TrackKind, readonly string[]>>;
}

export const INITIAL_PLAYER_STATE: PlayerState = {
  track: null,
  songs: [],
  lastSongId: null,
  status: 'idle',
  time: 0,
  duration: 0,
  rate: 1,
  resumeAt: {},
  dismissed: false,
  onScreen: { episode: [], song: [] },
};

export const trackKey = (track: Pick<Track, 'kind' | 'id'>): string => `${track.kind}:${track.id}`;

export const isSameTrack = (a: Pick<Track, 'kind' | 'id'> | null, b: Pick<Track, 'kind' | 'id'> | null): boolean =>
  a !== null && b !== null && a.kind === b.kind && a.id === b.id;

export function episodeTrack(episode: EpisodeView, fetchedAt: number): Track | null {
  if (episode.audio_url === null) return null;
  return {
    kind: 'episode',
    id: episode.id,
    title: episode.title,
    artist: 'Radio',
    album: episodeDateLabel(episode.publish_date),
    durationSec: episode.duration_sec,
    url: episode.audio_url,
    fetchedAt,
  };
}

export function songTrack(song: SongView, fetchedAt: number): Track | null {
  if (song.audio_url === null) return null;
  return {
    kind: 'song',
    id: song.id,
    title: song.title,
    artist: 'Tus canciones',
    album: 'Radio',
    durationSec: song.duration_sec,
    url: song.audio_url,
    fetchedAt,
  };
}

/** Un margen antes del vencimiento, para no arrancar con una firma que se corta enseguida. */
const EXPIRY_MARGIN_MS = 5 * 60 * 1000;

export function isExpired(track: Pick<Track, 'fetchedAt'>, now: number): boolean {
  return now - track.fetchedAt >= SIGNED_URL_SECONDS * 1000 - EXPIRY_MARGIN_MS;
}

/** Hay algo a medio escuchar: suena, quedó en pausa por la mitad o no pudo seguir. */
export function isEngaged(state: PlayerState): boolean {
  if (state.track === null) return false;
  return state.status === 'playing' || state.status === 'error' || (state.status === 'paused' && state.time > 0);
}

/**
 * La barrita se ve con algo a medio escuchar que no tiene sus mandos en pantalla. Casi siempre es fuera
 * de Radio; en Radio, solo si la lista volvió sin esa pista y no habría cómo pausarla.
 */
export function showsMiniPlayer(state: PlayerState): boolean {
  if (state.track === null || state.dismissed || !isEngaged(state)) return false;
  return !state.onScreen[state.track.kind].includes(state.track.id);
}

/** Al cambiar de pista, qué posiciones se guardan. Entre canciones no se guarda ninguna: empiezan de cero. */
export function resumeAfterSwitch(state: PlayerState, next: Track): Record<string, number> {
  const { track, time, status } = state;
  const saved = { ...state.resumeAt };
  if (track === null || isSameTrack(track, next)) return saved;
  if (track.kind === 'song' || next.kind === 'song') {
    for (const key of Object.keys(saved)) if (key.startsWith('song:') && key !== trackKey(next)) delete saved[key];
  }
  const betweenSongs = track.kind === 'song' && next.kind === 'song';
  if (!betweenSongs && status !== 'ended' && time > 0) saved[trackKey(track)] = time;
  else delete saved[trackKey(track)];
  return saved;
}

/** Lo que el reproductor usa de un HTMLAudioElement, para probarlo sin navegador. */
export type PlayerAudio = EventTarget &
  Pick<HTMLAudioElement, 'src' | 'currentTime' | 'duration' | 'paused' | 'ended' | 'error' | 'readyState' | 'playbackRate' | 'defaultPlaybackRate' | 'play' | 'pause'>;

interface PlayerDeps {
  /** Vuelve a pedir la lista, con direcciones firmadas nuevas. */
  refresh: (kind: TrackKind) => Promise<Track[]>;
  /** No se pudo seguir porque falló el pedido de la lista: el motivo. */
  onFail?: (reason: unknown) => void;
  now?: () => number;
}

export type Player = ReturnType<typeof createPlayer>;

export function createPlayer({ refresh, onFail, now = Date.now }: PlayerDeps) {
  let state = INITIAL_PLAYER_STATE;
  const listeners = new Set<() => void>();
  let audio: PlayerAudio | null = null;
  /** Lo último que pidió la persona, que puede no coincidir con audio.paused mientras se renueva la dirección. */
  let wantsPlay = false;
  /** Posición a poner cuando lleguen los metadatos del archivo recién cargado. */
  let pendingTime: number | null = null;
  /** Cambia con cada carga: lo que quedó en camino para la anterior se descarta. */
  let loadId = 0;
  let refreshing = false;
  /** Una sola renovación por cada play, así un archivo roto no entra en bucle. */
  let refreshed = false;
  let renewingQueue = false;
  let shownEpisodeId: string | null = null;

  const set = (change: Partial<PlayerState>) => {
    state = { ...state, ...change };
    for (const notify of listeners) notify();
  };

  const syncSession = () => syncMediaSession(state);

  /** Al cambiar src el navegador vuelve a defaultPlaybackRate: van los dos. */
  function applyRate(track: Track) {
    if (!audio) return;
    const rate = track.kind === 'episode' ? state.rate : 1;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
  }

  function setRate(rate: number) {
    set({ rate });
    if (state.track) applyRate(state.track);
  }

  function load(track: Track, at: number) {
    if (!audio) return;
    loadId++;
    refreshing = false;
    pendingTime = at > 0 ? at : null;
    audio.src = track.url;
    applyRate(track);
    set({ track, time: at, duration: track.durationSec ?? 0, lastSongId: track.kind === 'song' ? track.id : state.lastSongId });
    showInMediaSession(track, player);
    syncSession();
  }

  function fail() {
    wantsPlay = false;
    set({ status: 'error' });
    audio?.pause();
    syncSession();
  }

  /** Llama a play() ya mismo, sin esperar nada: iOS lo exige dentro del toque y dentro de «ended». */
  function start() {
    if (!audio) return;
    wantsPlay = true;
    set({ status: 'playing', dismissed: false });
    const id = loadId;
    audio.play().catch((err: unknown) => {
      if (id !== loadId || !wantsPlay) return;
      const name = err instanceof Error ? err.name : '';
      // AbortError: lo cortó otra carga o una pausa. NotSupportedError: lo atiende el evento «error».
      if (name === 'AbortError' || name === 'NotSupportedError') return;
      wantsPlay = false;
      set({ status: 'paused' });
      syncSession();
    });
  }

  async function renew() {
    const track = state.track;
    if (!track || refreshing) return;
    if (refreshed) return fail();
    refreshed = true;
    refreshing = true;
    const id = loadId;
    let list: Track[] = [];
    let reason: unknown = null;
    try {
      list = await refresh(track.kind);
    } catch (err) {
      reason = err;
    }
    if (id !== loadId || !audio) return;
    refreshing = false;
    if (track.kind === 'song') updateSongs(list);
    const fresh = list.find((t) => t.id === track.id);
    if (fresh) {
      // Si terminó mientras llegaba la lista, el próximo play empieza de cero.
      load(fresh, state.status === 'ended' ? 0 : state.time);
      if (wantsPlay) start();
      return;
    }
    // Si lo que ya estaba bajado sigue sonando, no se lo interrumpe.
    if (!audio.error || !wantsPlay) return;
    const next = track.kind === 'song' && list.length > 0 ? nextTrack(songIndex(), state.songs.length) : null;
    if (next === null) {
      fail();
      if (reason !== null) onFail?.(reason);
      return;
    }
    // La borraron: se saltea y sale de la cola.
    moveTo(next);
    updateSongs(list);
  }

  /** De cada canción queda la firma más nueva, venga de la cola o de una lista que Radio pidió antes. */
  function withFreshest(songs: readonly Track[]): Track[] {
    return songs.map((song) => {
      const known = state.songs.find((s) => s.id === song.id);
      return known && known.fetchedAt > song.fetchedAt ? { ...song, url: known.url, fetchedAt: known.fetchedAt } : song;
    });
  }

  /** Cambia la cola sin tocar lo que suena. Si la actual ya no viene, conserva su lugar hasta que termine. */
  function updateSongs(songs: readonly Track[]) {
    const { track } = state;
    // Vacía es que Storage no firmó, o que no queda ninguna: en los dos casos sirve más la cola que ya está.
    if (track?.kind !== 'song' || songs.length === 0) return;
    const queue = withFreshest(songs);
    const position = (song: Track) => queue.findIndex((s) => s.id === song.id);
    if (position(track) === -1) {
      const following = state.songs.slice(songIndex() + 1).find((s) => position(s) !== -1);
      queue.splice(following ? position(following) : queue.length, 0, track);
    }
    set({ songs: queue });
  }

  /**
   * Con la pantalla bloqueada la canción siguiente arranca dentro de «ended», sin tiempo de pedir nada:
   * si su firma no llega a ese momento, se renueva mientras suena esta. Un intento por canción o por play.
   */
  async function renewQueue() {
    const next = state.track?.kind === 'song' ? state.songs[songIndex() + 1] : undefined;
    const remainingMs = Math.max(0, state.duration - state.time) * 1000;
    if (!next || renewingQueue || !isExpired(next, now() + remainingMs)) return;
    renewingQueue = true;
    // Si falla no se avisa: lo que suena sigue, y la siguiente prueba renovar cuando le toque.
    updateSongs(await refresh('song').catch((): Track[] => []));
    renewingQueue = false;
  }

  /** Después de cada play: si la dirección venció se cambia la actual, y si no, se cuida la que sigue. */
  function renewIfNeeded(track: Track) {
    void (isExpired(track, now()) ? renew() : renewQueue());
  }

  function resume() {
    const track = state.track;
    if (!track) return;
    refreshed = false;
    if (state.status === 'ended') {
      pendingTime = null;
      set({ time: 0 });
    }
    if (audio?.error) load(track, state.time);
    start();
    renewIfNeeded(track);
  }

  function switchTo(track: Track) {
    const resumeAt = resumeAfterSwitch(state, track);
    const at = resumeAt[trackKey(track)] ?? 0;
    delete resumeAt[trackKey(track)];
    refreshed = false;
    set({ resumeAt });
    load(track, at);
  }

  function playTrack(track: Track) {
    if (!isSameTrack(state.track, track)) switchTo(track);
    else if (state.track && isExpired(state.track, now()) && !isExpired(track, now())) {
      load(track, state.status === 'ended' ? 0 : state.time);
    }
    resume();
  }

  /** Radio muestra otro episodio: la velocidad vuelve a 1x. */
  function showEpisode(id: string) {
    if (shownEpisodeId !== null && shownEpisodeId !== id) setRate(1);
    shownEpisodeId = id;
  }

  function moveTo(index: number) {
    const song = state.songs[index];
    if (!song) return;
    const keepPlaying = wantsPlay;
    switchTo(song);
    if (keepPlaying) {
      start();
      renewIfNeeded(song);
    } else set({ status: 'paused' });
  }

  const songIndex = () => state.songs.findIndex((s) => isSameTrack(s, state.track));

  function syncPosition() {
    onAudio.timeupdate();
    syncSession();
  }

  const onAudio: Record<string, () => void> = {
    play() {
      wantsPlay = true;
      set({ status: 'playing', dismissed: false });
      syncSession();
    },
    pause() {
      // Al terminar llega «pause» antes que «ended», y uno viejo puede llegar después de otro play.
      // Con un error el navegador lo pausa solo: ahí decide «error», no es una pausa de la persona.
      if (!audio?.paused || audio.ended || audio.error || state.status === 'error' || state.status === 'idle') return;
      wantsPlay = false;
      set({ status: 'paused' });
      syncSession();
    },
    ended() {
      const next = state.track?.kind === 'song' ? nextTrack(songIndex(), state.songs.length) : null;
      if (next !== null) {
        // Con la pantalla bloqueada iOS solo deja seguir si src y play() van acá mismo, en este evento
        // y sobre este elemento. Por eso no pasa por un render ni por un efecto.
        wantsPlay = true;
        moveTo(next);
        return;
      }
      wantsPlay = false;
      set({ status: 'ended', time: state.duration });
      syncSession();
    },
    timeupdate() {
      if (audio && pendingTime === null && !audio.error) set({ time: audio.currentTime });
    },
    loadedmetadata() {
      if (audio && pendingTime !== null) {
        audio.currentTime = pendingTime;
        pendingTime = null;
      }
      onAudio.durationchange();
    },
    durationchange() {
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) set({ duration: audio.duration });
      syncSession();
    },
    // La pantalla bloqueada hace avanzar la posición sola: si la red frena el audio, hay que corregirla.
    waiting: syncPosition,
    playing: syncPosition,
    seeked: syncSession,
    ratechange: syncSession,
    error() {
      // Sin play de por medio no se muestra nada: el próximo play vuelve a cargar.
      if (wantsPlay && !refreshing) void renew();
    },
  };

  const player = {
    getState: (): PlayerState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Toma el <audio> del layout. Devuelve cómo soltarlo: fuera de las pestañas no suena nada. */
    attach(element: PlayerAudio): () => void {
      audio = element;
      for (const [event, handler] of Object.entries(onAudio)) element.addEventListener(event, handler);
      if (state.track) showInMediaSession(state.track, player);
      return () => {
        for (const [event, handler] of Object.entries(onAudio)) element.removeEventListener(event, handler);
        element.pause();
        loadId++;
        refreshing = false;
        wantsPlay = false;
        audio = null;
        if (state.status === 'playing') set({ status: 'paused' });
        clearMediaSession();
      };
    },

    /** Deja listo el episodio que muestra Radio, sin sonar. No toca nada que esté a medio escuchar. */
    cueEpisode(track: Track) {
      const free = state.track === null || state.status === 'idle' || state.status === 'ended';
      // Otro episodio a medio escuchar conserva también su velocidad.
      if (!free && state.track?.kind === 'episode' && !isSameTrack(state.track, track)) return;
      showEpisode(track.id);
      if (!free) return;
      if (isSameTrack(state.track, track)) {
        // La misma, sin empezar y con la firma vencida: se cambia por la nueva.
        if (state.track && state.status === 'idle' && isExpired(state.track, now())) load(track, state.time);
        return;
      }
      switchTo(track);
      set({ status: 'idle' });
    },

    /** Eligió un episodio de la lista: si sonaba otro, se frena. Una canción sigue. */
    selectEpisode(track: Track) {
      if (state.track?.kind === 'episode' && !isSameTrack(state.track, track)) {
        player.pause();
        showEpisode(track.id);
        switchTo(track);
        set({ status: 'idle' });
      } else player.cueEpisode(track);
    },

    playEpisode(track: Track) {
      showEpisode(track.id);
      playTrack(track);
    },

    /** Toca una canción de la lista y deja la lista como cola. */
    playSong(songs: readonly Track[], id: string) {
      const queue = withFreshest(songs);
      const song = queue.find((s) => s.id === id);
      if (!song) return;
      set({ songs: queue });
      playTrack(song);
    },

    /** Llegó la lista de nuevo: renueva la cola sin tocar lo que suena. */
    updateSongs,

    /** Radio avisa qué pistas tienen sus mandos a la vista: para esas no hace falta la barrita. */
    setOnScreen(kind: TrackKind, ids: readonly string[]) {
      set({ onScreen: { ...state.onScreen, [kind]: ids } });
    },

    /** Sigue con la pista actual. */
    play: resume,

    pause() {
      wantsPlay = false;
      audio?.pause();
      if (state.status === 'playing') set({ status: 'paused' });
      syncSession();
    },

    toggle() {
      if (state.status === 'playing') player.pause();
      else resume();
    },

    /** Canción siguiente. En la última, o con un episodio, no hace nada. */
    next() {
      if (state.track?.kind !== 'song') return;
      const next = nextTrack(songIndex(), state.songs.length);
      if (next !== null) moveTo(next);
    },

    /** Canción anterior, o el principio de esta si ya sonó un rato. */
    previous() {
      if (state.track?.kind !== 'song') return;
      const prev = previousTrack(songIndex(), state.time);
      if (prev.restart) player.seekTo(0);
      else moveTo(prev.index);
    },

    seekTo(seconds: number) {
      if (!audio || !state.track || !Number.isFinite(seconds)) return;
      const time = clampSeek(0, seconds, state.duration > 0 ? state.duration : Infinity);
      if (audio.readyState === 0 || pendingTime !== null) pendingTime = time;
      else audio.currentTime = time;
      set({ time, status: state.status === 'ended' ? 'paused' : state.status });
    },

    seekBy(delta: number) {
      player.seekTo(state.time + delta);
    },

    /** Mueve una pista que no es la actual: arranca de ahí cuando le den play. */
    setResumePoint(track: Track, seconds: number) {
      set({ resumeAt: { ...state.resumeAt, [trackKey(track)]: clampSeek(0, seconds, track.durationSec ?? Infinity) } });
    },

    /** La velocidad del episodio: 1x, 1.25x, 1.5x y vuelve. */
    cycleRate() {
      setRate(nextSpeed(state.rate));
    },

    /** Cierra la barrita. La posición queda guardada en Radio. */
    dismiss() {
      if (state.status !== 'playing') set({ dismissed: true });
    },
  };

  return player;
}
