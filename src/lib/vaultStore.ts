// v3 local persistence: stores the encrypted CRDT change-log, profile metadata,
// and the master-password-wrapped root keys in IndexedDB. Everything here is
// ciphertext or non-secret metadata — no plaintext secrets are ever persisted.

import Dexie, { type Table } from "dexie";

export type SettingRow = { id: "config" | "local" | "syncUrl" | "syncCursors"; value: string };
export type ProfileRow = {
  id: string;
  name: string;
  wrappedDek: string; // JSON WrappedDek
  createdAt: string;
};
export type ChangeRow = { seq?: number; profileId: string; blob: string };

export type VaultConfigV3 = {
  version: 3;
  accountPublicKey: string;
  createdAt: string;
};

class EnvaulteV3Db extends Dexie {
  settings!: Table<SettingRow, string>;
  profiles!: Table<ProfileRow, string>;
  changes!: Table<ChangeRow, number>;

  constructor() {
    super("envaulte-v3");
    this.version(1).stores({
      settings: "id",
      profiles: "id",
      changes: "++seq, profileId",
    });
  }
}

export const vdb = new EnvaulteV3Db();

export async function hasVault(): Promise<boolean> {
  return Boolean(await vdb.settings.get("local"));
}

export async function saveLocalWrapped(json: string): Promise<void> {
  await vdb.settings.put({ id: "local", value: json });
}

export async function getLocalWrapped(): Promise<string | null> {
  return (await vdb.settings.get("local"))?.value ?? null;
}

export async function saveConfig(cfg: VaultConfigV3): Promise<void> {
  await vdb.settings.put({ id: "config", value: JSON.stringify(cfg) });
}

export async function getConfig(): Promise<VaultConfigV3 | null> {
  const row = await vdb.settings.get("config");
  return row ? (JSON.parse(row.value) as VaultConfigV3) : null;
}

export async function saveProfile(profile: ProfileRow): Promise<void> {
  await vdb.profiles.put(profile);
}

export async function listProfiles(): Promise<ProfileRow[]> {
  const rows = await vdb.profiles.toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function appendChange(profileId: string, blob: string): Promise<void> {
  await vdb.changes.add({ profileId, blob });
}

export async function getChanges(profileId: string): Promise<string[]> {
  const rows = await vdb.changes.where("profileId").equals(profileId).sortBy("seq");
  return rows.map((row) => row.blob);
}

export async function deleteProfile(profileId: string): Promise<void> {
  await vdb.transaction("rw", vdb.profiles, vdb.changes, async () => {
    await vdb.profiles.delete(profileId);
    const keys = await vdb.changes.where("profileId").equals(profileId).primaryKeys();
    await vdb.changes.bulkDelete(keys);
  });
}

export async function destroyAll(): Promise<void> {
  await vdb.transaction("rw", vdb.settings, vdb.profiles, vdb.changes, async () => {
    await vdb.settings.clear();
    await vdb.profiles.clear();
    await vdb.changes.clear();
  });
}

// --- Sync settings + cursors ---

// Default zero-knowledge sync relay (EV-030). Injected at build time from
// `VITE_SYNC_URL` (set in a gitignored `.env.local`) so the deployer's personal
// relay URL is not hard-coded in the public repo. Empty => the user must enter a
// URL in the Sync dialog. The server only ever stores ciphertext (server/worker.js).
export const DEFAULT_SYNC_URL = import.meta.env.VITE_SYNC_URL ?? "";

export async function getSyncUrl(): Promise<string> {
  return (await vdb.settings.get("syncUrl"))?.value ?? DEFAULT_SYNC_URL;
}

export async function setSyncUrl(url: string): Promise<void> {
  await vdb.settings.put({ id: "syncUrl", value: url });
}

export async function getSyncCursors(): Promise<Record<string, number>> {
  const row = await vdb.settings.get("syncCursors");
  return row ? (JSON.parse(row.value) as Record<string, number>) : {};
}

export async function setSyncCursor(profileId: string, cursor: number): Promise<void> {
  const cursors = await getSyncCursors();
  cursors[profileId] = cursor;
  await vdb.settings.put({ id: "syncCursors", value: JSON.stringify(cursors) });
}
