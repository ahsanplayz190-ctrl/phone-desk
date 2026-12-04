import {
  buildTrustedAuthPayload,
  computePublicKeyId,
  exportPublicKeySpki,
  generateTrustedKeyPair,
  signTrustedPayload,
} from './shared/identity.js';

export interface StoredDeviceKeyRecord {
  keyId: string;
  publicKeySpki: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  createdAt: number;
}

const DB_NAME = 'phonedesk_trusted_keys_v2';
const STORE_NAME = 'device_keys';
const RECORD_ID = 'primary_ecdsa_p256';

let memoryFallback: StoredDeviceKeyRecord | null = null;

function openKeysDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbGet(db: IDBDatabase): Promise<StoredDeviceKeyRecord | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_ID);
      req.onsuccess = () => resolve((req.result as StoredDeviceKeyRecord | undefined) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(db: IDBDatabase, value: StoredDeviceKeyRecord): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, RECORD_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOrCreateDeviceKeyRecord(): Promise<StoredDeviceKeyRecord | null> {
  if (typeof globalThis.crypto?.subtle === 'undefined') return null;

  try {
    const db = await openKeysDb();
    try {
      const existing = await idbGet(db);
      if (existing?.privateKey && existing?.publicKeySpki && existing?.keyId) {
        return existing;
      }
      const pair = await generateTrustedKeyPair(false);
      const publicKeySpki = await exportPublicKeySpki(pair.publicKey);
      const keyId = await computePublicKeyId(publicKeySpki);
      const record: StoredDeviceKeyRecord = {
        keyId,
        publicKeySpki,
        privateKey: pair.privateKey,
        publicKey: pair.publicKey,
        createdAt: Date.now(),
      };
      await idbPut(db, record);
      return record;
    } finally {
      db.close();
    }
  } catch {
    if (memoryFallback) return memoryFallback;
    try {
      const pair = await generateTrustedKeyPair(false);
      const publicKeySpki = await exportPublicKeySpki(pair.publicKey);
      const keyId = await computePublicKeyId(publicKeySpki);
      memoryFallback = {
        keyId,
        publicKeySpki,
        privateKey: pair.privateKey,
        publicKey: pair.publicKey,
        createdAt: Date.now(),
      };
      return memoryFallback;
    } catch {
      return null;
    }
  }
}

export async function signTrustedAuthChallenge(params: {
  challengeNonce: string;
  requestId: string;
  targetDeviceId: string;
  clientId: string;
}): Promise<{ keyId: string; publicKeySpki: string; signature: string } | null> {
  const rec = await getOrCreateDeviceKeyRecord();
  if (!rec) return null;
  const payload = buildTrustedAuthPayload(params);
  const signature = await signTrustedPayload(rec.privateKey, payload);
  return {
    keyId: rec.keyId,
    publicKeySpki: rec.publicKeySpki,
    signature,
  };
}

export async function clearDeviceKeyRecord(): Promise<void> {
  memoryFallback = null;
  try {
    const db = await openKeysDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(RECORD_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore
  }
}
