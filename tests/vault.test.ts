import { describe, expect, it } from 'vitest';
import { deriveKey, formatCode, isRightKey, newCode, openNote, parseCode, sealCheck, sealNote } from '@/lib/vault';

const VAULT = '00000000-0000-4000-8000-000000000001';
const ID = '00000000-0000-4000-8000-00000000000a';
const body = { content: 'Comprar hilo verde 🌿', color: 'sage', status: 'pending' };

describe('la clave', () => {
  it('son 24 letras o números al azar y vuelve igual al pegarla', () => {
    const codes = Array.from({ length: 200 }, newCode);
    expect(new Set(codes).size).toBe(200);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{24}$/);
      expect(parseCode(` ${formatCode(code).toLowerCase()} `)).toBe(code);
    }
  });

  it('perdona las letras que se confunden y rechaza lo que no es una clave', () => {
    expect(parseCode('OIL0-AAAA-AAAA-AAAA-AAAA-AAAA')).toBe('0110AAAAAAAAAAAAAAAAAAAA');
    for (const bad of ['', 'hola', 'A'.repeat(23), 'A'.repeat(25), 'U'.repeat(24)]) expect(parseCode(bad)).toBeNull();
  });
});

describe('el cifrado', () => {
  it('abre con la misma clave y no deja ver nada de la nota', async () => {
    const code = newCode();
    const payload = await sealNote(await deriveKey(code, VAULT), ID, body);
    expect(payload).toMatch(/^[\w-]+$/);
    expect(Buffer.from(payload, 'base64url').toString('utf8')).not.toMatch(/Comprar|sage|pending|content/);
    expect(await openNote(await deriveKey(code, VAULT), ID, payload)).toEqual(body);
  });

  it('con otra clave, otra nota u otro grupo de notas no abre', async () => {
    const code = newCode();
    const key = await deriveKey(code, VAULT);
    const payload = await sealNote(key, ID, body);
    await expect(openNote(await deriveKey(newCode(), VAULT), ID, payload)).rejects.toThrow();
    await expect(openNote(key, VAULT, payload)).rejects.toThrow();
    await expect(openNote(await deriveKey(code, ID), ID, payload)).rejects.toThrow();
  });

  it('si alguien toca el texto, no abre', async () => {
    const key = await deriveKey(newCode(), VAULT);
    const bytes = Buffer.from(await sealNote(key, ID, body), 'base64url');
    bytes[20] = (bytes[20] ?? 0) ^ 1;
    await expect(openNote(key, ID, bytes.toString('base64url'))).rejects.toThrow();
  });

  it('la misma nota cifrada dos veces da distinto, y el largo no delata el texto', async () => {
    const key = await deriveKey(newCode(), VAULT);
    const [a, b, short] = await Promise.all([sealNote(key, ID, body), sealNote(key, ID, body), sealNote(key, ID, { ...body, content: 'té' })]);
    expect(a).not.toBe(b);
    expect(short.length).toBe(a.length);
  });

  it('la nota más larga posible entra en el tope de la base y vuelve entera', async () => {
    const key = await deriveKey(newCode(), VAULT);
    for (const content of ['\u0001'.repeat(500), 'ñ€'.repeat(250), '🌿'.repeat(250), 'x'.repeat(256)]) {
      const payload = await sealNote(key, ID, { ...body, content });
      expect(payload.length).toBeLessThanOrEqual(6000);
      expect(await openNote(key, ID, payload)).toEqual({ ...body, content });
    }
  });

  it('la clave se puede comprobar sin abrir ninguna nota', async () => {
    const code = newCode();
    const check = await sealCheck(await deriveKey(code, VAULT));
    expect(await isRightKey(await deriveKey(code, VAULT), check)).toBe(true);
    expect(await isRightKey(await deriveKey(newCode(), VAULT), check)).toBe(false);
    expect(await isRightKey(await deriveKey(code, VAULT), '%%%')).toBe(false);
  });
});
