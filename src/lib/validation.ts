import { ECDH } from 'node:crypto';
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
  type PushSubscriptionInput,
} from './types';

/** Lo que Postgres no guarda y terminaba en un 500: U+0000 y medio emoji (un sustituto UTF-16 suelto). */
const UNSTORABLE = /[\u0000\p{Surrogate}]/u;

/** Texto libre: sin espacios en las puntas y sin caracteres que la base rechaza. */
const freeText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !UNSTORABLE.test(v), 'Tiene un carácter que no se puede guardar');

export const newNoteSchema = z
  .object({
    content: freeText(NOTE_MAX_LENGTH).min(1),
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
  .object({ topic: freeText(TOPIC_MAX_LENGTH).min(1) })
  .strict() satisfies z.ZodType<NewTopicInput, unknown>;

/** La nota es opcional: vacía o ausente se guarda como null. */
export const newRecommendationSchema = z
  .object({
    kind: z.enum(RECOMMENDATION_KINDS),
    title: freeText(RECOMMENDATION_TITLE_MAX_LENGTH).min(1),
    note: freeText(RECOMMENDATION_NOTE_MAX_LENGTH)
      .nullish()
      .transform((v) => (v ? v : null)),
  })
  .strict() satisfies z.ZodType<NewRecommendationInput, unknown>;

// --- «Tus canciones» (radio-8) ---------------------------------------------------------------------

export const newSongSchema = z
  .object({
    title: freeText(SONG_TITLE_MAX_LENGTH).min(1),
    note: freeText(SONG_NOTE_MAX_LENGTH)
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

// --- Aviso de la mañana (despues-2) ----------------------------------------------------------------

/** Los servicios de avisos de Apple, Google, Mozilla y Microsoft: el envío no le pega a ningún otro sitio. */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

const pushEndpoint = z
  .string()
  .max(2048)
  .refine((v) => {
    if (!URL.canParse(v)) return false;
    const url = new URL(v);
    return url.protocol === 'https:' && url.port === '' && PUSH_HOSTS.some((host) => host.test(url.hostname));
  }, 'No es un servicio de avisos conocido');

const BASE64URL = /^[\w-]{1,100}={0,2}$/;

/** Un punto de la curva P-256: con otra cosa el cifrado falla en cada envío. */
function isP256Point(v: string): boolean {
  if (!BASE64URL.test(v) || Buffer.from(v, 'base64url').length !== 65) return false;
  try {
    ECDH.convertKey(v, 'prime256v1', 'base64url');
    return true;
  } catch {
    return false;
  }
}

/** El navegador manda también expirationTime: se descarta. */
export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpoint,
  keys: z.object({
    p256dh: z.string().refine(isP256Point, 'Clave inválida'),
    auth: z.string().refine((v) => BASE64URL.test(v) && Buffer.from(v, 'base64url').length === 16, 'Clave inválida'),
  }),
}) satisfies z.ZodType<PushSubscriptionInput, unknown>;

export const pushUnsubscribeSchema = z.object({ endpoint: pushEndpoint }).strict();
