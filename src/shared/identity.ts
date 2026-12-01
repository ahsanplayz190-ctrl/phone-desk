// AUTO-SYNCED FROM shared/src — do not edit directly; run `npm run sync:shared` from repo root.
export const DEVICE_ID_LENGTH = 9;
export const DEVICE_ID_REGEX = /^\d{9}$/;

export const AUTH_LIMITS = {
  maxFailedAttempts: 5,
  lockoutMs: 5 * 60 * 1000,
  challengeTtlMs: 60 * 1000,
  sessionTokenTtlMs: 12 * 60 * 60 * 1000,
  maxMessageBytes: 256 * 1024,
  pbkdf2Iterations: 100_000,
} as const;

/** Normalize a user-entered ID by removing whitespace and hyphens. */
export function normalizeDeviceId(raw: string): string {
  return raw.replace(/[\s-]+/g, '').trim();
}

export function isValidDeviceId(raw: string): boolean {
  return DEVICE_ID_REGEX.test(normalizeDeviceId(raw));
}

/** Format a 9-digit device ID as `123 456 789` for legible display. */
export function formatDeviceId(raw: string): string {
  const digits = normalizeDeviceId(raw);
  if (!DEVICE_ID_REGEX.test(digits)) return raw;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
}

/**
 * Generate a cryptographically random 9-digit ID in [100000000, 999999999]
 * using rejection sampling on WebCrypto `getRandomValues`.
 */
export function generateDeviceId(): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('WebCrypto API unavailable for secure ID generation');
  }
  const range = 900_000_000;
  const maxValid = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  while (true) {
    cryptoApi.getRandomValues(buf);
    if (buf[0] < maxValid) {
      return String(100_000_000 + (buf[0] % range));
    }
  }
}

/**
 * Generate a 6-digit numeric session PIN using rejection sampling.
 */
export function generateSessionPin(length = 6): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('WebCrypto API unavailable for secure PIN generation');
  }
  const digits = '0123456789';
  const maxByte = Math.floor(256 / 10) * 10;
  const buf = new Uint8Array(1);
  let pin = '';
  while (pin.length < length) {
    cryptoApi.getRandomValues(buf);
    if (buf[0] < maxByte) {
      pin += digits[buf[0] % 10];
    }
  }
  return pin;
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Constant-time equality check for hex/string digests. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Derive a 256-bit secret key hash using PBKDF2-HMAC-SHA256.
 * Used so neither disk storage nor signaling wire ever carries plaintext passwords/PINs.
 */
export async function deriveSecretVerifier(
  secret: string,
  saltHex: string,
  iterations: number = AUTH_LIMITS.pbkdf2Iterations,
): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  const digest = await subtle.digest('SHA-256', bits);
  return bytesToHex(new Uint8Array(digest));
}

export async function computeChallengeProof(
  verifierHex: string,
  challengeNonce: string,
): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const keyBytes = hexToBytes(verifierHex);
  const key = await subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await subtle.sign('HMAC', key, new TextEncoder().encode(challengeNonce));
  return bytesToHex(new Uint8Array(sig));
}
