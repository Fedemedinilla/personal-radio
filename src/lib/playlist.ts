import { formatTime } from './radio';

// Las reglas de «Tus canciones» en Radio (radio-8). Puras, para probarlas sin navegador.

/** Con más de esto sonado, «anterior» vuelve al principio de la misma canción, como en cualquier reproductor. */
export const RESTART_AFTER_SEC = 3;

/** La que sigue al terminar; en la última, null: la playlist no da la vuelta sola. */
export function nextTrack(index: number, count: number): number | null {
  return index + 1 < count ? index + 1 : null;
}

export function previousTrack(index: number, currentTime: number): { index: number; restart: boolean } {
  if (currentTime > RESTART_AFTER_SEC || index === 0) return { index, restart: true };
  return { index: index - 1, restart: false };
}

export function songDurationLabel(seconds: number | null): string {
  return seconds === null ? '' : formatTime(seconds);
}

/** «cancion_del_mate-v2.mp3» → «cancion del mate v2»: un punto de partida para el título. */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.mp3$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cuando un <audio> empieza, los demás de la página se pausan: nunca suenan dos a la vez. */
export function pauseOthers(playing: HTMLMediaElement): void {
  for (const el of Array.from(document.querySelectorAll('audio'))) if (el !== playing && !el.paused) el.pause();
}
