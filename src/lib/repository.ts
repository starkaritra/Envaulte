import { db } from "./db";
import {
  decryptWithVaultKey,
  encryptWithVaultKey,
  generateRecoveryKey,
  generateVaultKey,
  needsRewrap,
  recoveryKeyHint,
  unwrapSecret,
  wrapSecret,
} from "./crypto";
import {
  isLegacyBank,
  isLegacyCredential,
  migrateBank,
  migrateCredential,
} from "./migrate";
import type {
  DbGroupRecord,
  DbItemRecord,
  DbSetting,
  EncryptedPacket,
  UnlockResult,
  VaultConfig,
  VaultGroup,
  VaultItem,
  VaultPayload,
} from "../types";

const DEFAULT_PAYLOAD: VaultPayload = { groups: [], items: [] };
const CURRENT_CONTENT_VERSION = 3;

// AAD binds each ciphertext to its logical record identity so blobs cannot be
// swapped or relocated in the DB without failing authentication.
const groupAad = (id: string) => `group:${id}`;
const itemAad = (id: string) => `item:${id}`;

export async function vaultExists(): Promise<boolean> {
  const config = await db.settings.get("config");
  const masterKey = await db.settings.get("master-key");
  return Boolean(config && masterKey);
}

export async function createVault(masterPassword: string): Promise<{
  recoveryKey: string;
  result: UnlockResult;
}> {
  const vaultKey = generateVaultKey();
  const recoveryKey = generateRecoveryKey();
  const now = new Date().toISOString();

  const config: VaultConfig = {
    version: CURRENT_CONTENT_VERSION,
    createdAt: now,
    updatedAt: now,
    recoveryKeyHint: recoveryKeyHint(recoveryKey),
    storageEngine: "indexeddb",
    kdfAlg: "Argon2id",
  };

  const masterPacket = await wrapSecret(masterPassword, vaultKey);
  const recoveryPacket = await wrapSecret(recoveryKey, vaultKey);

  await db.transaction("rw", db.settings, db.groups, db.items, async () => {
    await db.settings.clear();
    await db.groups.clear();
    await db.items.clear();

    await db.settings.bulkPut([
      { id: "config", value: config },
      { id: "master-key", value: masterPacket },
      { id: "recovery-key", value: recoveryPacket },
    ] satisfies DbSetting[]);
  });

  return {
    recoveryKey,
    result: { session: { vaultKey }, payload: DEFAULT_PAYLOAD },
  };
}

export async function unlockVault(masterPassword: string): Promise<UnlockResult> {
  const masterKeyRecord = await db.settings.get("master-key");
  if (!masterKeyRecord) {
    throw new Error("Vault has not been initialized.");
  }

  const masterPacket = masterKeyRecord.value as EncryptedPacket;
  const vaultKey = await unwrapSecret(masterPassword, masterPacket);

  // Opportunistically upgrade the master-key wrapping to the strongest KDF.
  if (needsRewrap(masterPacket)) {
    const upgraded = await wrapSecret(masterPassword, vaultKey);
    await db.settings.put({ id: "master-key", value: upgraded });
    await patchConfig({ kdfAlg: "Argon2id" });
  }

  const payload = await loadPayload(vaultKey);
  return { session: { vaultKey }, payload };
}

export async function resetMasterPassword(
  recoveryKey: string,
  nextMasterPassword: string
): Promise<void> {
  const recoveryRecord = await db.settings.get("recovery-key");
  if (!recoveryRecord) {
    throw new Error("Recovery key is not configured.");
  }

  const vaultKey = await unwrapSecret(recoveryKey, recoveryRecord.value as EncryptedPacket);
  const masterPacket = await wrapSecret(nextMasterPassword, vaultKey);
  await db.settings.put({ id: "master-key", value: masterPacket });
  await patchConfig({ kdfAlg: "Argon2id" });
}

export async function getVaultConfig(): Promise<VaultConfig | null> {
  const config = await db.settings.get("config");
  return (config?.value as VaultConfig | undefined) ?? null;
}

export async function saveGroup(vaultKey: string, group: VaultGroup): Promise<void> {
  const payload = await encryptWithVaultKey(vaultKey, group, groupAad(group.id));
  await db.groups.put({ id: group.id, payload, updatedAt: group.updatedAt });
  await touchConfig();
}

export async function saveItem(vaultKey: string, item: VaultItem): Promise<void> {
  const payload = await encryptWithVaultKey(vaultKey, item, itemAad(item.id));
  await db.items.put({
    id: item.id,
    bankId: item.groupId,
    payload,
    updatedAt: item.updatedAt,
  });
  await touchConfig();
}

export async function deleteGroup(groupId: string): Promise<void> {
  await db.transaction("rw", db.groups, db.items, async () => {
    await db.groups.delete(groupId);
    const itemIds = await db.items.where("bankId").equals(groupId).primaryKeys();
    await db.items.bulkDelete(itemIds);
  });
  await touchConfig();
}

export async function deleteItem(itemId: string): Promise<void> {
  await db.items.delete(itemId);
  await touchConfig();
}

export async function destroyVault(): Promise<void> {
  await db.transaction("rw", db.settings, db.groups, db.items, async () => {
    await db.settings.clear();
    await db.groups.clear();
    await db.items.clear();
  });
}

async function loadPayload(vaultKey: string): Promise<VaultPayload> {
  const [groupRows, itemRows] = await Promise.all([
    db.groups.toArray(),
    db.items.toArray(),
  ]);

  const groups = await Promise.all(groupRows.map((row) => decryptGroupRow(vaultKey, row)));
  const items = await Promise.all(itemRows.map((row) => decryptItemRow(vaultKey, row)));

  // If any record was migrated from a legacy shape, persist the upgrade so the
  // conversion happens exactly once, then bump the content version.
  const migrated =
    groups.some((g) => g.migrated) || items.some((i) => i.migrated);
  if (migrated) {
    await persistMigration(
      vaultKey,
      groups.filter((g) => g.migrated).map((g) => g.value),
      items.filter((i) => i.migrated).map((i) => i.value)
    );
    await patchConfig({ version: CURRENT_CONTENT_VERSION });
  }

  return {
    groups: groups
      .map((g) => g.value)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    items: items
      .map((i) => i.value)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
}

async function decryptGroupRow(
  vaultKey: string,
  row: DbGroupRecord
): Promise<{ value: VaultGroup; migrated: boolean }> {
  const raw = await decryptWithVaultKey<unknown>(vaultKey, row.payload, groupAad(row.id));
  if (isLegacyBank(raw)) {
    return { value: migrateBank(raw), migrated: true };
  }
  return { value: raw as VaultGroup, migrated: false };
}

async function decryptItemRow(
  vaultKey: string,
  row: DbItemRecord
): Promise<{ value: VaultItem; migrated: boolean }> {
  const raw = await decryptWithVaultKey<unknown>(vaultKey, row.payload, itemAad(row.id));
  if (isLegacyCredential(raw)) {
    return { value: migrateCredential(raw), migrated: true };
  }
  return { value: raw as VaultItem, migrated: false };
}

async function persistMigration(
  vaultKey: string,
  groups: VaultGroup[],
  items: VaultItem[]
): Promise<void> {
  await Promise.all([
    ...groups.map((group) => saveGroup(vaultKey, group)),
    ...items.map((item) => saveItem(vaultKey, item)),
  ]);
}

async function patchConfig(patch: Partial<VaultConfig>): Promise<void> {
  const config = await getVaultConfig();
  if (!config) {
    return;
  }
  await db.settings.put({
    id: "config",
    value: { ...config, ...patch, updatedAt: new Date().toISOString() },
  });
}

async function touchConfig(): Promise<void> {
  await patchConfig({});
}
