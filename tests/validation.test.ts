import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_COOKIE, adminCookieValue } from '@/lib/auth';
import {
  newRecommendationSchema,
  newSongSchema,
  newTopicSchema,
  pinSchema,
} from '@/lib/validation';

// La base falla como Postgres ante U+0000: si la validación lo deja pasar, la ruta da 500.
vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: () => {
    throw new Error('invalid byte sequence for encoding "UTF8": 0x00');
  },
}));

describe('validación', () => {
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
    expect(newTopicSchema.parse({ topic: 'pan\n\tleche 🌿' }).topic).toBe('pan\n\tleche 🌿');
  });

  // JSON.stringify lo manda como \ud83d y Postgres no lo acepta en un json: también era un 500.
  it.each(cases)('$name: rechaza medio emoji (un sustituto UTF-16 suelto)', ({ schema, bad }) => {
    const withHalf = (half: string) => JSON.parse(JSON.stringify(bad).replace('\\u0000', half)) as unknown;
    expect(schema.safeParse(withHalf('\\ud83d')).success).toBe(false);
    expect(schema.safeParse(withHalf('\\udf3f')).success).toBe(false);
    expect(schema.safeParse(withHalf('\\ud83c\\udf3f')).success).toBe(true);
  });

  it('POST /api/fede/topics responde 400, no 500', async () => {
    process.env.COOKIE_SECRET = 'test-secret';
    process.env.ADMIN_PIN = '4321';
    const cookie = `${ADMIN_COOKIE}=${await adminCookieValue('test-secret', '4321', Date.now())}`;
    const { POST } = await import('@/app/api/fede/topics/route');
    const res = await POST(
      new NextRequest('http://localhost/api/fede/topics', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ topic: NUL }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
