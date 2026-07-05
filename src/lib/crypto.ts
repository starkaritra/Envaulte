import type { EncryptedPacket } from "../types";

const SALT_BYTES = 16;
const IV_BYTES = 12;
const ITERATIONS = 250000;

export function generateRecoveryKey(): string {
  const bytes = createRandomBytes(18);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 12)}-${hex.slice(12, 24)}-${hex.slice(24, 36)}`.toUpperCase();
}

export function generateVaultKey(): string {
  return bytesToBase64(createRandomBytes(32));
}

export function recoveryKeyHint(recoveryKey: string): string {
  return recoveryKey.slice(-6);
}

export async function wrapSecret(secret: string, plaintext: string): Promise<EncryptedPacket> {
  const salt = createRandomBytes(SALT_BYTES);
  const iv = createRandomBytes(IV_BYTES);
  const key = await deriveKey(secret, salt);
  const plaintextBytes = toArrayBuffer(new TextEncoder().encode(plaintext));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    plaintextBytes
  );

  return {
    version: 1,
    iterations: ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function unwrapSecret(secret: string, packet: EncryptedPacket): Promise<string> {
  const salt = base64ToBytes(packet.salt);
  const iv = base64ToBytes(packet.iv);
  const ciphertext = base64ToBytes(packet.ciphertext);
  const key = await deriveKey(secret, salt, packet.iterations || ITERATIONS);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );

  return new TextDecoder().decode(plaintext);
}

export async function encryptWithVaultKey<T>(
  vaultKey: string,
  value: T
): Promise<EncryptedPacket> {
  const iv = createRandomBytes(IV_BYTES);
  const key = await importVaultKey(vaultKey);
  const plaintext = toArrayBuffer(new TextEncoder().encode(JSON.stringify(value)));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    plaintext
  );

  return {
    version: 1,
    iterations: 1,
    salt: "",
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptWithVaultKey<T>(
  vaultKey: string,
  packet: EncryptedPacket
): Promise<T> {
  const iv = base64ToBytes(packet.iv);
  const ciphertext = base64ToBytes(packet.ciphertext);
  const key = await importVaultKey(vaultKey);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );

  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

async function deriveKey(
  masterPassword: string,
  salt: Uint8Array,
  iterations = ITERATIONS
): Promise<CryptoKey> {
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(new TextEncoder().encode(masterPassword)),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: toArrayBuffer(salt),
      iterations,
      hash: "SHA-256",
    },
    passwordKey,
    {
      name: "AES-GCM",
      length: 256,
    },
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

async function importVaultKey(vaultKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(base64ToBytes(vaultKey)),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
