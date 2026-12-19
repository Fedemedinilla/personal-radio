import { localDate } from './episode-date';

// SPEC §5.1: los días de episodio, la app abre en Radio. Lo que decidió Federico el 19/12:
// - solo con la app instalada: en una pestaña de Safari ella ve la bienvenida;
// - una vez por día: si después va a Notas, se queda ahí;
// - solo si el episodio de hoy ya salió: si el pipeline falló, no tiene sentido una Radio vacía.
// Se resuelve en el cliente: iOS guarda el start_url del manifest al instalar y no sabe si hay episodio.
const EPISODE_WEEKDAYS = new Set([1, 3, 5]);
export const OPENED_RADIO_KEY = 'pr-opened-radio';

export interface OpenRadioContext {
  now: Date;
  standalone: boolean;
  /** La fecha (YYYY-MM-DD) en que la app ya abrió sola en Radio, o null. */
  lastOpenedDate: string | null;
  /** publish_date del episodio más nuevo publicado, o null si no hay. */
  latestEpisodeDate: string | null;
}

export function shouldOpenRadio(ctx: OpenRadioContext): boolean {
  if (!ctx.standalone) return false;
  const today = localDate(ctx.now);
  if (ctx.lastOpenedDate === today) return false;
  if (!EPISODE_WEEKDAYS.has(new Date(`${today}T12:00:00Z`).getUTCDay())) return false;
  return ctx.latestEpisodeDate === today;
}
