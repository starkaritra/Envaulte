import { unwrapSecret, wrapSecret } from "./crypto";
import type { VaultPayload } from "../types";

// Encrypted, portable backup file. The vault payload is serialized and wrapped
// under a user-supplied passphrase (independent of the master password) using
// the same Argon2id + AES-GCM scheme as the vault itself.

const BACKUP_MAGIC = "envaulte-backup";
const BACKUP_VERSION = 1;

export type BackupFile = {
  magic: typeof BACKUP_MAGIC;
  version: number;
  createdAt: string;
  packet: Awaited<ReturnType<typeof wrapSecret>>;
};

export async function exportVault(
  payload: VaultPayload,
  passphrase: string
): Promise<string> {
  const packet = await wrapSecret(passphrase, JSON.stringify(payload));
  const file: BackupFile = {
    magic: BACKUP_MAGIC,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    packet,
  };
  return JSON.stringify(file, null, 2);
}

export async function importVault(
  fileContents: string,
  passphrase: string
): Promise<VaultPayload> {
  let file: BackupFile;
  try {
    file = JSON.parse(fileContents) as BackupFile;
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }
  if (file.magic !== BACKUP_MAGIC) {
    throw new Error("This file is not an Envaulte backup.");
  }

  const json = await unwrapSecret(passphrase, file.packet);
  const payload = JSON.parse(json) as VaultPayload;
  if (!Array.isArray(payload.groups) || !Array.isArray(payload.items)) {
    throw new Error("Backup contents are malformed.");
  }
  return payload;
}
