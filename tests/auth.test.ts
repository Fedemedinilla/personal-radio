import { describe, expect, it } from 'vitest';
import {
  accessCookieValue,
  adminCookieValue,
  ADMIN_MAX_AGE_SEC,
  clientIp,
  hashIp,
  isValidAccessCookie,
  isValidAccessKey,
  isValidAdminCookie,
  isValidPin,
  safeEqual,
} from '@/lib/auth';

const SECRET = 'test-secret';
const TOKEN = 'token-largo-de-prueba';
const NOW = Date.UTC(2026, 11, 15, 12);

describe('link de invitación', () => {
  it('acepta solo el token exacto', async () => {
    expect(await isValidAccessKey(SECRET, TOKEN, TOKEN)).toBe(true);
    expect(await isValidAccessKey(SECRET, TOKEN, TOKEN + 'x')).toBe(false);
    expect(await isValidAccessKey(SECRET, TOKEN, '')).toBe(false);
    expect(await isValidAccessKey(SECRET, '', '')).toBe(false);
  });

  it('la cookie vale con el token actual y deja de valer si se cambia', async () => {
    const value = await accessCookieValue(SECRET, TOKEN);
    expect(value).not.toContain(TOKEN);
    expect(await isValidAccessCookie(SECRET, TOKEN, value)).toBe(true);
    expect(await isValidAccessCookie(SECRET, 'token-nuevo', value)).toBe(false);
    expect(await isValidAccessCookie('otro-secret', TOKEN, value)).toBe(false);
    expect(await isValidAccessCookie(SECRET, TOKEN, undefined)).toBe(false);
  });
});

describe('sesión de /fede', () => {
  it('vale hasta que vence', async () => {
    const value = await adminCookieValue(SECRET, '1234', NOW);
    expect(await isValidAdminCookie(SECRET, '1234', value, NOW)).toBe(true);
    expect(await isValidAdminCookie(SECRET, '1234', value, NOW + (ADMIN_MAX_AGE_SEC - 60) * 1000)).toBe(true);
    expect(await isValidAdminCookie(SECRET, '1234', value, NOW + (ADMIN_MAX_AGE_SEC + 1) * 1000)).toBe(false);
  });

  it('no vale con otro PIN, otra firma ni un vencimiento editado', async () => {
    const value = await adminCookieValue(SECRET, '1234', NOW);
    const [exp, sig] = value.split('.');
    expect(await isValidAdminCookie(SECRET, '9999', value, NOW)).toBe(false);
    expect(await isValidAdminCookie(SECRET, '1234', `${Number(exp) + 9999}.${sig}`, NOW)).toBe(false);
    expect(await isValidAdminCookie(SECRET, '1234', `${exp}.x${sig}`, NOW)).toBe(false);
    expect(await isValidAdminCookie(SECRET, '1234', 'basura', NOW)).toBe(false);
  });
});

describe('PIN', () => {
  it('compara 4 dígitos exactos', async () => {
    expect(await isValidPin(SECRET, '0420', '0420')).toBe(true);
    expect(await isValidPin(SECRET, '0420', '0421')).toBe(false);
    expect(await isValidPin(SECRET, '0420', '420')).toBe(false);
    expect(await isValidPin(SECRET, '0420', '0420 ')).toBe(false);
  });
});

describe('utilidades', () => {
  it('safeEqual distingue largo y contenido', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });

  it('el hash de IP no deja la IP en claro y separa pin de access', async () => {
    const pin = await hashIp(SECRET, '203.0.113.7', 'pin');
    expect(pin).not.toContain('203');
    expect(pin).not.toBe(await hashIp(SECRET, '203.0.113.7', 'access'));
  });

  it('toma la primera IP de x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
    expect(clientIp(new Headers())).toBe('unknown');
  });
});
