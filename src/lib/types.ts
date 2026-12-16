// Tipos compartidos (CLAUDE.md, regla 1). Reflejan supabase/migrations/.

export const NOTE_COLORS = ['butter', 'blush', 'sage', 'sky', 'lavender'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const NOTE_AUTHORS = ['ella', 'fede'] as const;
export type NoteAuthor = (typeof NOTE_AUTHORS)[number];

export const NOTE_STATUSES = ['pending', 'included', 'done'] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const NOTE_MAX_LENGTH = 500;

export interface Note {
  id: string;
  content: string;
  color: NoteColor;
  author: NoteAuthor;
  status: NoteStatus;
  episode_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Lo que ve el tablero: nunca lleva author, siempre es 'ella'. */
export type BoardNote = Pick<Note, 'id' | 'content' | 'color' | 'status' | 'created_at' | 'updated_at'>;

export interface NewNoteInput {
  content: string;
  color: NoteColor;
}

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
  audio_url: string | null;
  duration_sec: number | null;
  summary_md: string;
  script_json: ScriptPayload;
  created_at: string;
}

export interface ScriptPayload {
  title: string;
  daily_phrase: string;
  summary_md: string;
  dialogue: Array<{ speaker: 'HostA' | 'HostB'; text: string }>;
}

export type RecommendationKind = 'song' | 'book' | 'film' | 'place';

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
