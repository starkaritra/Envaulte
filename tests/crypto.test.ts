import { describe, expect, it } from "vitest";
import {
  decryptWithVaultKey,
  encryptWithVaultKey,
  generateRecoveryKey,
  generateVaultKey,
  needsRewrap,
  unwrapSecret,
  wrapSecret,
} from "../src/lib/crypto";
import type { EncryptedPacket } from "../src/types";

describe("secret wrapping (Argon2id)", () => {
  it("round-trips the vault key under a password", async () => {
    const vaultKey = generateVaultKey();
    const packet = await wrapSecret("correct horse battery", vaultKey);
    expect(packet.kdf?.alg).toBe("Argon2id");
    const unwrapped = await unwrapSecret("correct horse battery", packet);
    expect(unwrapped).toBe(vaultKey);
  });

  it("rejects a wrong password", async () => {
    const packet = await wrapSecret("right-password", generateVaultKey());
    await expect(unwrapSecret("wrong-password", packet)).rejects.toBeTruthy();
  });

  it("flags legacy PBKDF2 packets for rewrap", async () => {
    const argonPacket = await wrapSecret("pw", generateVaultKey());
    expect(needsRewrap(argonPacket)).toBe(false);

    const legacy: EncryptedPacket = {
      version: 1,
      iterations: 250000,
      salt: "AAAA",
      iv: "AAAA",
      ciphertext: "AAAA",
    };
    expect(needsRewrap(legacy)).toBe(true);
  });
});

describe("record encryption (AES-GCM + AAD)", () => {
  it("round-trips a typed record with AAD binding", async () => {
    const vaultKey = generateVaultKey();
    const value = { hello: "world", n: 42 };
    const packet = await encryptWithVaultKey(vaultKey, value, "item:abc");
    const back = await decryptWithVaultKey(vaultKey, packet, "item:abc");
    expect(back).toEqual(value);
  });

  it("fails to decrypt when AAD is tampered (blob relocation)", async () => {
    const vaultKey = generateVaultKey();
    const packet = await encryptWithVaultKey(vaultKey, { x: 1 }, "item:original");
    // Attempt to read it as a different record id => AAD mismatch, no legacy
    // fallback because the packet is v2 with a real tag.
    await expect(
      decryptWithVaultKey(vaultKey, packet, "item:attacker")
    ).rejects.toBeTruthy();
  });

  it("falls back for legacy blobs written without AAD", async () => {
    const vaultKey = generateVaultKey();
    // Encrypt WITHOUT aad (simulating a v1 record).
    const legacyPacket = await encryptWithVaultKey(vaultKey, { legacy: true });
    // Reader passes an AAD; decryption should still succeed via fallback.
    const back = await decryptWithVaultKey<{ legacy: boolean }>(
      vaultKey,
      legacyPacket,
      "item:legacy"
    );
    expect(back.legacy).toBe(true);
  });
});

describe("key generation", () => {
  it("generates a formatted recovery key", () => {
    const key = generateRecoveryKey();
    expect(key).toMatch(/^[0-9A-F]{12}-[0-9A-F]{12}-[0-9A-F]{12}$/);
  });

  it("generates a 32-byte base64 vault key", () => {
    const key = generateVaultKey();
    expect(atob(key).length).toBe(32);
  });
});
