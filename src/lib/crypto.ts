import { argon2id } from "hash-wasm";
import type { Argon2Kdf, EncryptedPacket, Pbkdf2Kdf, WrapKdf } from "../types";

// --- Tunable KDF defaults (v2) ---------------------------------------------
// Argon2id is memory-hard, so it resists GPU/ASIC cracking far better than
// PBKDF2. These are OWASP-aligned interactive-login parameters and are stored
// per-packet, so raising them later never locks out existing vaults.
const ARGON2_MEMORY_KIB = 64 * 1024; // 64 MiB
const ARGON2_ITERATIONS = 3;
const ARGON2_PARALLELISM = 1;

// Legacy PBKDF2 default (only used to *read* v1 packets, never to create new ones).
const LEGACY_PBKDF2_ITERATIONS = 250000;

const SALT_BYTES = 16;
const IV_BYTES = 12;
const PACKET_VERSION = 2;

export function generateRecoveryKey(): string {
  const bytes = createRandomBytes(18);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 12)}-${hex.slice(12, 24)}-${hex.slice(24, 36)}`.toUpperCase();
}

export function generateVaultKey(): string {
  return bytesToBase64(createRandomBytes(32));
}

export function recoveryKeyHint(recoveryKey: string): string {
  return recoveryKey.slice(-4);
}

// --- Secret wrapping (master password / recovery key protect the vault key) --

/** Wrap `plaintext` (the vault key) under a password-derived key using Argon2id. */
export async function wrapSecret(secret: string, plaintext: string): Promise<EncryptedPacket> {
  const salt = createRandomBytes(SALT_BYTES);
  const kdf: Argon2Kdf = {
    alg: "Argon2id",
    memoryKiB: ARGON2_MEMORY_KIB,
    iterations: ARGON2_ITERATIONS,
    parallelism: ARGON2_PARALLELISM,
    salt: bytesToBase64(salt),
  };
  const key = await deriveWrapKey(secret, kdf);
  const iv = createRandomBytes(IV_BYTES);
  const ciphertext = await encryptRaw(key, iv, new TextEncoder().encode(plaintext));

  return {
    v: PACKET_VERSION,
    kdf,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

/** Unwrap a secret packet, transparently handling both Argon2id (v2) and legacy PBKDF2 (v1). */
export async function unwrapSecret(secret: string, packet: EncryptedPacket): Promise<string> {
  const kdf = resolveKdf(packet);
  const key = await deriveWrapKey(secret, kdf);
  const iv = base64ToBytes(packet.iv);
  const plaintext = await decryptRaw(key, iv, base64ToBytes(packet.ciphertext));
  return new TextDecoder().decode(plaintext);
}

/** True if the packet was wrapped with a KDF/params weaker than the current default. */
export function needsRewrap(packet: EncryptedPacket): boolean {
  const kdf = resolveKdf(packet);
  return kdf.alg !== "Argon2id" || kdf.memoryKiB < ARGON2_MEMORY_KIB;
}

// --- Record encryption (vault key protects each group/item) ------------------

/**
 * Encrypt a record under the raw vault key. `aad` cryptographically binds the
 * ciphertext to its record identity (e.g. "item:<id>"), so an attacker with DB
 * access cannot swap or relocate blobs without detection.
 */
export async function encryptWithVaultKey<T>(
  vaultKey: string,
  value: T,
  aad?: string
): Promise<EncryptedPacket> {
  const key = await importVaultKey(vaultKey);
  const iv = createRandomBytes(IV_BYTES);
  const ciphertext = await encryptRaw(
    key,
    iv,
    new TextEncoder().encode(JSON.stringify(value)),
    aad
  );

  return {
    v: PACKET_VERSION,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

/**
 * Decrypt a record. v2 packets carry an AAD binding; if AAD verification fails
 * we retry once without AAD so legacy v1 blobs (written before binding existed)
 * still open. Tampered v2 blobs fail both paths and throw.
 */
export async function decryptWithVaultKey<T>(
  vaultKey: string,
  packet: EncryptedPacket,
  aad?: string
): Promise<T> {
  const key = await importVaultKey(vaultKey);
  const iv = base64ToBytes(packet.iv);
  const ciphertext = base64ToBytes(packet.ciphertext);

  try {
    const plaintext = await decryptRaw(key, iv, ciphertext, aad);
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch (error) {
    if (aad === undefined) {
      throw error;
    }
    // Legacy fallback: v1 blobs have no AAD.
    const plaintext = await decryptRaw(key, iv, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  }
}

// --- Internals ---------------------------------------------------------------

function resolveKdf(packet: EncryptedPacket): WrapKdf {
  if (packet.kdf) {
    return packet.kdf;
  }
  // Legacy v1 packet: PBKDF2 with salt/iterations stored as flat fields.
  const legacy: Pbkdf2Kdf = {
    alg: "PBKDF2",
    hash: "SHA-256",
    iterations: packet.iterations || LEGACY_PBKDF2_ITERATIONS,
    salt: packet.salt ?? "",
  };
  return legacy;
}

async function deriveWrapKey(secret: string, kdf: WrapKdf): Promise<CryptoKey> {
  if (kdf.alg === "Argon2id") {
    const rawKey = await argon2id({
      password: secret,
      salt: base64ToBytes(kdf.salt),
      memorySize: kdf.memoryKiB,
      iterations: kdf.iterations,
      parallelism: kdf.parallelism,
      hashLength: 32,
      outputType: "binary",
    });
    return crypto.subtle.importKey(
      "raw",
      toArrayBuffer(rawKey),
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  // PBKDF2 (legacy read path).
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(new TextEncoder().encode(secret)),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: toArrayBuffer(base64ToBytes(kdf.salt)),
      iterations: kdf.iterations,
      hash: kdf.hash,
    },
    passwordKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptRaw(
  key: CryptoKey,
  iv: Uint8Array,
  data: Uint8Array,
  aad?: string
): Promise<Uint8Array> {
  const params: AesGcmParams = { name: "AES-GCM", iv: toArrayBuffer(iv) };
  if (aad !== undefined) {
    params.additionalData = toArrayBuffer(new TextEncoder().encode(aad));
  }
  const buffer = await crypto.subtle.encrypt(params, key, toArrayBuffer(data));
  return new Uint8Array(buffer);
}

async function decryptRaw(
  key: CryptoKey,
  iv: Uint8Array,
  data: Uint8Array,
  aad?: string
): Promise<Uint8Array> {
  const params: AesGcmParams = { name: "AES-GCM", iv: toArrayBuffer(iv) };
  if (aad !== undefined) {
    params.additionalData = toArrayBuffer(new TextEncoder().encode(aad));
  }
  const buffer = await crypto.subtle.decrypt(params, key, toArrayBuffer(data));
  return new Uint8Array(buffer);
}

async function importVaultKey(vaultKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(base64ToBytes(vaultKey)),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function createRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}
