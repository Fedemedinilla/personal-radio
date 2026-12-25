// Tipos compartidos (CLAUDE.md, regla 1). Reflejan supabase/migrations/.

export const NOTE_COLORS = ['butter', 'blush', 'sage', 'sky', 'lavender'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const NOTE_AUTHORS = ['ella', 'fede'] as const;
export type NoteAuthor = (typeof NOTE_AUTHORS)[number];

export const NOTE_STATUSES = ['pending', 'included', 'done'] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const NOTE_RECIPIENTS = ['board', 'fede'] as const;
/** board: el tablero de ella. fede: el buzón «Para Fede», que solo se ve en /fede. */
export type NoteRecipient = (typeof NOTE_RECIPIENTS)[number];

export const NOTE_MAX_LENGTH = 500;

export interface Note {
  id: string;
  content: string;
  color: NoteColor;
  author: NoteAuthor;
  status: NoteStatus;
  recipient: NoteRecipient;
  episode_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Lo que ve el tablero: nunca lleva author, siempre es 'ella'. */
export type BoardNote = Pick<Note, 'id' | 'content' | 'color' | 'status' | 'created_at' | 'updated_at'>;

export interface NewNoteInput {
  content: string;
  color: NoteColor;
  /** La manda al buzón de Federico en vez del tablero. */
  forFede?: boolean;
}

/** Lo que ve Federico en su buzón. */
export type InboxNote = Pick<Note, 'id' | 'content' | 'created_at'>;

/** El tablero solo puede marcar como hecha o volver a pendiente; 'included' lo pone el pipeline. */
export interface NoteUpdateInput {
  status?: Extract<NoteStatus, 'pending' | 'done'>;
  color?: NoteColor;
}

export interface Episode {
  id: string;
  publish_date: string;
  title: string;
  daily_phrase: string;
  /** Ruta dentro del bucket privado episodes-audio (episodes/YYYY-MM-DD.mp3); la app la firma. */
  audio_path: string | null;
  duration_sec: number | null;
  summary_md: string;
  script_json: ScriptPayload;
  created_at: string;
}

export const SPEAKERS = ['HostA', 'HostB'] as const;
/** HostA: energía organizada y práctica. HostB: cómplice, con humor seco (SPEC §3). */
export type Speaker = (typeof SPEAKERS)[number];

export interface DialogueLine {
  speaker: Speaker;
  text: string;
}

/** El contrato del guion (SPEC §3). Lo valida scriptPayloadSchema en src/lib/script.ts. */
export interface ScriptPayload {
  title: string;
  daily_phrase: string;
  summary_md: string;
  dialogue: DialogueLine[];
}

export const RECOMMENDATION_KINDS = ['song', 'book', 'film', 'place'] as const;
export type RecommendationKind = (typeof RECOMMENDATION_KINDS)[number];

/** Topes de /fede: la base solo pide texto no vacío, el tope lo pone la app. */
export const TOPIC_MAX_LENGTH = 200;
export const RECOMMENDATION_TITLE_MAX_LENGTH = 200;
export const RECOMMENDATION_NOTE_MAX_LENGTH = 500;

export interface NewTopicInput {
  topic: string;
}

export interface NewRecommendationInput {
  kind: RecommendationKind;
  title: string;
  note: string | null;
}

export interface Topic {
  id: string;
  topic: string;
  last_used_at: string | null;
}

export interface Recommendation {
  id: string;
  kind: RecommendationKind;
  title: string;
  note: string | null;
  used_at: string | null;
}

export interface Settings {
  use_calendar: boolean;
  calendar_id: string | null;
  context_md: string;
}

export const HEAT_LEVELS = ['none', 'warm', 'strong'] as const;
/** none: sin aviso. warm: agua y ropa liviana. strong: además sombra y evitar el mediodía. */
export type HeatLevel = (typeof HEAT_LEVELS)[number];

export const UV_CATEGORIES = ['low', 'moderate', 'high', 'very_high', 'extreme'] as const;
export type UvCategory = (typeof UV_CATEGORIES)[number];

/** El bloque 1 del episodio (SPEC §3): el clima de un día en CABA, ya derivado. */
export interface WeatherDay {
  date: string;
  temp_max: number;
  temp_min: number;
  feels_max: number;
  feels_min: number;
  uv_max: number;
  uv_category: UvCategory;
  heat: HeatLevel;
  /** Hora local de Buenos Aires, HH:MM. */
  sunset: string;
}

/** Lo que el pipeline junta para un episodio (SPEC §3). Cada fuente puede faltar: el bloque se saltea. */
/** Un artículo de Wikipedia en español, recortado (src/lib/wikipedia.ts). */
export interface WikiArticle {
  title: string;
  url: string;
  text: string;
}

/** Bloque 5: un hecho del feed «un día como hoy» de Wikipedia (src/lib/onthisday.ts). */
export interface OnThisDayEvent {
  year: number;
  text: string;
  /** El comienzo del resumen de la primera página del hecho, si hay. */
  context: string | null;
}

/** Bloque 3: el tema y el artículo de donde sale el dato curioso. */
export interface TopicFact {
  topic: string;
  /** true si el tema es de la lista genérica del código y no de `topics`. */
  generic: boolean;
  article: WikiArticle;
}

/** Bloque 4, cuando no queda una recomendación de Federico sin usar (src/lib/documentary.ts). */
export interface DocumentaryPick {
  /** El tema de `topics` con el que se buscó; null si salió de la lista genérica. */
  topic: Pick<Topic, 'id' | 'topic'> | null;
  article: WikiArticle;
}

export interface EpisodeSources {
  /** YYYY-MM-DD, el día en que sale el episodio. */
  date: string;
  weather: WeatherDay | null;
  /** Bloque 2: notas pendientes del tablero, solo author = 'ella' y recipient = 'board'. */
  notes: Pick<Note, 'id' | 'content'>[];
  /** Bloque 6: la nota sorpresa de fede pendiente más vieja. */
  surprise: Pick<Note, 'id' | 'content'> | null;
  /** El próximo tema de `topics`, si hay: se marca como usado al publicar. */
  topic: Pick<Topic, 'id' | 'topic'> | null;
  /** El dato curioso con su artículo; null si Wikipedia no trajo nada. */
  fact: TopicFact | null;
  /** Bloque 5: hasta cinco hechos livianos; vacío si Wikipedia no trajo nada. */
  onThisDay: OnThisDayEvent[];
  recommendation: Pick<Recommendation, 'id' | 'kind' | 'title' | 'note'> | null;
  /** Con un documental, recommendation es null: el bloque 4 lleva uno solo. */
  documentary: DocumentaryPick | null;
  /** Los viernes, una película estrenada en los últimos meses (src/lib/premieres.ts). */
  premiere: WikiArticle | null;
  /** settings.context_md, el contexto personal que carga Federico. */
  context: string;
}

/** Lo que la pestaña Radio recibe de un episodio. Nunca lleva script_json ni la ruta del audio. */
export interface EpisodeView {
  id: string;
  publish_date: string;
  title: string;
  daily_phrase: string;
  summary_md: string;
  duration_sec: number | null;
  /** Dirección firmada por unas horas, o null si el episodio salió solo escrito. */
  audio_url: string | null;
}

// --- «Tus canciones» (radio-8) ---------------------------------------------------------------------

export const SONG_TITLE_MAX_LENGTH = 120;
export const SONG_NOTE_MAX_LENGTH = 200;
/** El tope del bucket songs-audio (migración 20261222000000). */
export const SONG_MAX_BYTES = 20 * 1024 * 1024;

export type SongStatus = 'pending' | 'ready';

/** Lo que ve Federico en /fede. */
export interface Song {
  id: string;
  title: string;
  note: string | null;
  duration_sec: number | null;
  position: number;
  status: SongStatus;
  created_at: string;
}

/** Lo que ve ella en Radio: solo las listas, con la dirección firmada y sin la ruta. */
export interface SongView {
  id: string;
  title: string;
  note: string | null;
  duration_sec: number | null;
  audio_url: string | null;
}

export interface NewSongInput {
  title: string;
  note: string | null;
  /** El tamaño del archivo, para cortar antes de firmar si pasa el tope. */
  size_bytes: number;
}

/** Lo que devuelve PushSubscription.toJSON() y hace falta para mandar un aviso. */
export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
