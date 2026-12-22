import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, accessCookieValue } from '@/lib/auth';
import {
  newNoteSchema,
  newRecommendationSchema,
  newSongSchema,
  newTopicSchema,
  noteUpdateSchema,
  pinSchema,
} from '@/lib/validation';

// La base falla como Postgres ante U+0000: si la validación lo deja pasar, la ruta da 500.
vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: () => {
    throw new Error('invalid byte sequence for encoding "UTF8": 0x00');
  },
}));

describe('validación', () => {
  it('una nota nueva no puede elegir autor ni estado', () => {
    expect(newNoteSchema.safeParse({ content: 'x', color: 'sky', author: 'fede' }).success).toBe(false);
    expect(newNoteSchema.safeParse({ content: 'x', status: 'included' }).success).toBe(false);
    expect(newNoteSchema.parse({ content: '  pan  ' })).toEqual({ content: 'pan', color: 'butter' });
  });

  it('rechaza notas vacías, largas o de color desconocido', () => {
    expect(newNoteSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(newNoteSchema.safeParse({ content: 'a'.repeat(501) }).success).toBe(false);
    expect(newNoteSchema.safeParse({ content: 'x', color: 'rojo' }).success).toBe(false);
  });

  it('una nota nueva puede ir al buzón de Fede, y nada más que eso', () => {
    expect(newNoteSchema.parse({ content: 'para vos', forFede: true })).toEqual({
      content: 'para vos',
      color: 'butter',
      forFede: true,
    });
    expect(newNoteSchema.safeParse({ content: 'x', forFede: 'sí' }).success).toBe(false);
    expect(newNoteSchema.safeParse({ content: 'x', recipient: 'fede' }).success).toBe(false);
  });

  it('el tablero no puede marcar una nota como included', () => {
    expect(noteUpdateSchema.safeParse({ status: 'included' }).success).toBe(false);
    expect(noteUpdateSchema.safeParse({}).success).toBe(false);
    expect(noteUpdateSchema.safeParse({ status: 'done' }).success).toBe(true);
    expect(noteUpdateSchema.safeParse({ color: 'sage' }).success).toBe(true);
  });

  it('el PIN son 4 dígitos', () => {
    expect(pinSchema.safeParse({ pin: '1234' }).success).toBe(true);
    expect(pinSchema.safeParse({ pin: '12345' }).success).toBe(false);
    expect(pinSchema.safeParse({ pin: 'abcd' }).success).toBe(false);
  });
});

describe('carácter nulo (U+0000), que Postgres no guarda', () => {
  const NUL = 'a\u0000b';
  const song = { title: 'tema', size_bytes: 10 };
  const cases = [
    { name: 'nota', schema: newNoteSchema, ok: { content: 'ab' }, bad: { content: NUL } },
    { name: 'tema', schema: newTopicSchema, ok: { topic: 'ab' }, bad: { topic: NUL } },
    {
      name: 'título de recomendación',
      schema: newRecommendationSchema,
      ok: { kind: 'book', title: 'ab' },
      bad: { kind: 'book', title: NUL },
    },
    {
      name: 'nota de recomendación',
      schema: newRecommendationSchema,
      ok: { kind: 'book', title: 'ab', note: 'ab' },
      bad: { kind: 'book', title: 'ab', note: NUL },
    },
    { name: 'título de canción', schema: newSongSchema, ok: song, bad: { ...song, title: NUL } },
    { name: 'nota de canción', schema: newSongSchema, ok: { ...song, note: 'ab' }, bad: { ...song, note: NUL } },
  ];

  it.each(cases)('$name: lo rechaza', ({ schema, ok, bad }) => {
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse(bad).success).toBe(false);
  });

  it('los saltos de línea y los emojis siguen entrando', () => {
    expect(newNoteSchema.parse({ content: 'pan\n\tleche 🌿' }).content).toBe('pan\n\tleche 🌿');
  });

  // JSON.stringify lo manda como \ud83d y Postgres no lo acepta en un json: también era un 500.
  it.each(cases)('$name: rechaza medio emoji (un sustituto UTF-16 suelto)', ({ schema, bad }) => {
    const withHalf = (half: string) => JSON.parse(JSON.stringify(bad).replace('\\u0000', half)) as unknown;
    expect(schema.safeParse(withHalf('\\ud83d')).success).toBe(false);
    expect(schema.safeParse(withHalf('\\udf3f')).success).toBe(false);
    expect(schema.safeParse(withHalf('\\ud83c\\udf3f')).success).toBe(true);
  });

  it('POST /api/notes responde 400, no 500', async () => {
    process.env.COOKIE_SECRET = 'test-secret';
    process.env.APP_ACCESS_TOKEN = 'token-de-prueba-0123456789abcdef0';
    const cookie = `${ACCESS_COOKIE}=${await accessCookieValue('test-secret', process.env.APP_ACCESS_TOKEN)}`;
    const { POST } = await import('@/app/api/notes/route');
    const res = await POST(
      new NextRequest('http://localhost/api/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ content: NUL }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
