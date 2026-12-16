import { z } from 'zod';
import { NOTE_COLORS, NOTE_MAX_LENGTH, type NewNoteInput, type NoteUpdateInput } from './types';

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
