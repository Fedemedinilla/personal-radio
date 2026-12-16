import { describe, expect, it } from 'vitest';
import { newNoteSchema, noteUpdateSchema, pinSchema } from '@/lib/validation';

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
