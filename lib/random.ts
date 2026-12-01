// Uses the Web Crypto API so the same code runs in Node (>= 20) and in the browser.

// No 0/o/1/l/i to keep room codes easy to read aloud.
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomBytes(length: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

export function randomId(length: number): string {
  const bytes = randomBytes(length);
  let id = '';
  for (let i = 0; i < length; i++) {
    id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return id;
}

/** 128-bit hex secret. */
export function randomToken(): string {
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isRoomId(value: string): boolean {
  return /^[a-z0-9]{6}$/.test(value);
}
