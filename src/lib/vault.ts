// El cifrado de las notas (SPEC D12). Corre en el teléfono: la clave no sale de ahí.
// - La clave son 120 bits al azar, escritos como 24 letras y números para poder guardarlos.
// - De ella sale una AES-GCM de 256 bits con HKDF. Al ser al azar no hace falta un hash lento.
// - Cada texto lleva atado para qué es (additionalData): el servidor no puede cambiar una nota por otra.
// - El texto se rellena hasta un múltiplo de PAD_BLOCK: el tamaño no dice cuánto se escribió.
// Solo Web Crypto: corre igual en el navegador y en vitest.

/** Base32 de Crockford: sin I, L, O ni U, que se confunden al copiar a mano. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 24;
const IV_BYTES = 12;
const PAD_BLOCK = 256;
const CHECK_TEXT = 'personal-radio';

const encoder = new TextEncoder();

export interface NoteKey {
  vaultId: string;
  key: CryptoKey;
}

/** Una clave nueva, sin guiones. Cada byte da una letra: 256 es múltiplo de 32, así que no hay sesgo. */
export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => ALPHABET[b % 32]).join('');
}

/** De a cuatro, para leerla y copiarla. */
export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/** Lo que se pega o se escribe a mano, o null si no puede ser una clave. */
export function parseCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

export async function deriveKey(code: string, vaultId: string): Promise<NoteKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(code), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(vaultId), info: encoder.encode('personal-radio notes v1') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { vaultId, key };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

/** `purpose` tiene que ser el mismo al abrir. El relleno son ceros, que un JSON nunca lleva sueltos. */
async function seal(k: NoteKey, purpose: string, text: string): Promise<string> {
  const plain = encoder.encode(text);
  const padded = new Uint8Array(Math.ceil((plain.length + 1) / PAD_BLOCK) * PAD_BLOCK);
  padded.set(plain);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(purpose) }, k.key, padded);
  const out = new Uint8Array(IV_BYTES + sealed.byteLength);
  out.set(iv);
  out.set(new Uint8Array(sealed), IV_BYTES);
  return toBase64Url(out);
}

/** Tira si la clave no es la que cifró, o si alguien tocó el texto. */
async function open(k: NoteKey, purpose: string, payload: string): Promise<string> {
  const bytes = fromBase64Url(payload);
  const padded = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES), additionalData: encoder.encode(purpose) },
      k.key,
      bytes.subarray(IV_BYTES),
    ),
  );
  const end = padded.indexOf(0);
  return new TextDecoder().decode(end === -1 ? padded : padded.subarray(0, end));
}

const notePurpose = (k: NoteKey, id: string) => `note:${k.vaultId}:${id}`;
const checkPurpose = (k: NoteKey) => `check:${k.vaultId}`;

export function sealNote(k: NoteKey, id: string, body: unknown): Promise<string> {
  return seal(k, notePurpose(k, id), JSON.stringify(body));
}

export async function openNote(k: NoteKey, id: string, payload: string): Promise<unknown> {
  return JSON.parse(await open(k, notePurpose(k, id), payload)) as unknown;
}

export function sealCheck(k: NoteKey): Promise<string> {
  return seal(k, checkPurpose(k), CHECK_TEXT);
}

export async function isRightKey(k: NoteKey, check: string): Promise<boolean> {
  try {
    return (await open(k, checkPurpose(k), check)) === CHECK_TEXT;
  } catch {
    return false;
  }
}
