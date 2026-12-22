import { z } from 'zod';
import {
  NOTE_COLORS,
  NOTE_MAX_LENGTH,
  RECOMMENDATION_KINDS,
  RECOMMENDATION_NOTE_MAX_LENGTH,
  RECOMMENDATION_TITLE_MAX_LENGTH,
  SONG_MAX_BYTES,
  SONG_NOTE_MAX_LENGTH,
  SONG_TITLE_MAX_LENGTH,
  TOPIC_MAX_LENGTH,
  type NewNoteInput,
  type NewRecommendationInput,
  type NewSongInput,
  type NewTopicInput,
  type NoteUpdateInput,
} from './types';

export const newNoteSchema = z
  .object({
    content: z.string().trim().min(1).max(NOTE_MAX_LENGTH),
    color: z.enum(NOTE_COLORS).default('butter'),
    forFede: z.boolean().optional(),
  })
  .strict() satisfies z.ZodType<NewNoteInput, unknown>;

export const noteUpdateSchema = z
  .object({
    status: z.enum(['pending', 'done']).optional(),
    color: z.enum(NOTE_COLORS).optional(),
  })
  .strict()
  .refine((v) => v.status !== undefined || v.color !== undefined, {
    message: 'Mandá status o color',
  }) satisfies z.ZodType<NoteUpdateInput, unknown>;

export const noteIdSchema = z.uuid();

export const pinSchema = z.object({ pin: z.string().regex(/^\d{4}$/) }).strict();

export const listItemIdSchema = z.uuid();

export const newTopicSchema = z
  .object({ topic: z.string().trim().min(1).max(TOPIC_MAX_LENGTH) })
  .strict() satisfies z.ZodType<NewTopicInput, unknown>;

/** La nota es opcional: vacía o ausente se guarda como null. */
export const newRecommendationSchema = z
  .object({
    kind: z.enum(RECOMMENDATION_KINDS),
    title: z.string().trim().min(1).max(RECOMMENDATION_TITLE_MAX_LENGTH),
    note: z
      .string()
      .trim()
      .max(RECOMMENDATION_NOTE_MAX_LENGTH)
      .nullish()
      .transform((v) => (v ? v : null)),
  })
  .strict() satisfies z.ZodType<NewRecommendationInput, unknown>;

// --- «Tus canciones» (radio-8) ---------------------------------------------------------------------

export const newSongSchema = z
  .object({
    title: z.string().trim().min(1).max(SONG_TITLE_MAX_LENGTH),
    note: z
      .string()
      .trim()
      .max(SONG_NOTE_MAX_LENGTH)
      .nullish()
      .transform((v) => (v ? v : null)),
    size_bytes: z.number().int().positive().max(SONG_MAX_BYTES),
  })
  .strict() satisfies z.ZodType<NewSongInput, unknown>;

/** La duración que lee el navegador del MP3, redondeada a segundos. */
export const songReadySchema = z
  .object({ duration_sec: z.number().positive().max(1800).transform((n) => Math.max(1, Math.round(n))) })
  .strict();

export const songOrderSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(200).refine((ids) => new Set(ids).size === ids.length, 'ids repetidos') })
  .strict();
