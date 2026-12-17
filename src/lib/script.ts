import { z } from 'zod';
import { SPEAKERS, type ScriptPayload } from './types';

// Contrato del guion (SPEC.md §3, «Contrato del guion»). Claude devuelve este JSON
// con salida estructurada y el pipeline lo valida antes de mandarlo a la voz.

export const DAILY_PHRASE_MAX_CHARS = 110;
export const TITLE_MAX_CHARS = 100;
export const LINE_MAX_CHARS = 1200;
export const SUMMARY_MAX_CHARS = 4000;
export const DIALOGUE_MAX_LINES = 80;
/** Unos 5 minutos de audio (SPEC §3). Es una guía para el pipeline, no un error de forma. */
export const EPISODE_WORDS = { min: 650, max: 800 } as const;

/**
 * Cuenta caracteres como los ve una persona: un emoji o una letra con tilde
 * compuesta cuentan uno. String.length cuenta unidades UTF-16 y se pasa.
 */
export function charCount(text: string): number {
  return [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(text)].length;
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((v) => charCount(v) <= max, { message: `Máximo ${max} caracteres` });

export const dialogueLineSchema = z
  .object({
    speaker: z.enum(SPEAKERS),
    text: text(LINE_MAX_CHARS),
  })
  .strict();

export const scriptPayloadSchema = z
  .object({
    title: text(TITLE_MAX_CHARS),
    daily_phrase: text(DAILY_PHRASE_MAX_CHARS),
    summary_md: text(SUMMARY_MAX_CHARS),
    dialogue: z.array(dialogueLineSchema).min(2).max(DIALOGUE_MAX_LINES),
  })
  .strict()
  .refine((p) => SPEAKERS.every((s) => p.dialogue.some((l) => l.speaker === s)), {
    message: 'Hablan los dos conductores',
    path: ['dialogue'],
  }) satisfies z.ZodType<ScriptPayload, unknown>;

export type ScriptResult = { ok: true; payload: ScriptPayload } | { ok: false; issues: string[] };

/** Valida lo que devolvió Claude. Los problemas salen como ruta y mensaje, para el log del pipeline. */
export function parseScript(json: unknown): ScriptResult {
  const parsed = scriptPayloadSchema.safeParse(json);
  if (parsed.success) return { ok: true, payload: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`),
  };
}

/** Palabras del diálogo, para saber si el episodio quedó cerca de los 5 minutos. */
export function dialogueWords(payload: Pick<ScriptPayload, 'dialogue'>): number {
  return payload.dialogue.reduce((n, l) => n + (l.text.match(/\S+/g)?.length ?? 0), 0);
}

export function lengthVerdict(words: number): 'short' | 'ok' | 'long' {
  if (words < EPISODE_WORDS.min) return 'short';
  if (words > EPISODE_WORDS.max) return 'long';
  return 'ok';
}
