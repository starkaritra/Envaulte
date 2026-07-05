import { db } from "./db";
import {
  decryptWithVaultKey,
  generateRecoveryKey,
  generateVaultKey,
  recoveryKeyHint,
  unwrapSecret,
  wrapSecret,
  encryptWithVaultKey,
} from "./crypto";
import type {
  Bank,
  Credential,
  DbBankRecord,
  DbCredentialRecord,
  DbSetting,
  EncryptedPacket,
  UnlockResult,
  VaultConfig,
  VaultPayload,
} from "../types";

const DEFAULT_PAYLOAD: VaultPayload = {
  banks: [],
  credentials: [],
};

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
    version: 2,
    createdAt: now,
    updatedAt: now,
    recoveryKeyHint: recoveryKeyHint(recoveryKey),
    storageEngine: "indexeddb",
  };

  const masterPacket = await wrapSecret(masterPassword, vaultKey);
  const recoveryPacket = await wrapSecret(recoveryKey, vaultKey);

  await db.transaction("rw", db.settings, db.banks, db.credentials, async () => {
    await db.settings.clear();
    await db.banks.clear();
    await db.credentials.clear();

    await db.settings.bulkPut([
      { id: "config", value: config },
      { id: "master-key", value: masterPacket },
      { id: "recovery-key", value: recoveryPacket },
    ] satisfies DbSetting[]);
  });

  return {
    recoveryKey,
    result: {
      session: { masterPassword, vaultKey },
      payload: DEFAULT_PAYLOAD,
    },
  };
}

export async function unlockVault(masterPassword: string): Promise<UnlockResult> {
  const masterKeyRecord = await db.settings.get("master-key");
  if (!masterKeyRecord) {
    throw new Error("Vault has not been initialized.");
  }

  const vaultKey = await unwrapSecret(
    masterPassword,
    masterKeyRecord.value as EncryptedPacket
  );

  return {
    session: { masterPassword, vaultKey },
    payload: await loadPayload(vaultKey),
  };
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
}

export async function getVaultConfig(): Promise<VaultConfig | null> {
  const config = await db.settings.get("config");
  return (config?.value as VaultConfig | undefined) ?? null;
}

export async function saveBank(vaultKey: string, bank: Bank): Promise<void> {
  const payload = await encryptWithVaultKey(vaultKey, bank);
  await db.banks.put({ id: bank.id, payload, updatedAt: bank.updatedAt });
  await touchConfig();
}

export async function saveCredential(vaultKey: string, credential: Credential): Promise<void> {
  const payload = await encryptWithVaultKey(vaultKey, credential);
  await db.credentials.put({
    id: credential.id,
    bankId: credential.bankId,
    payload,
    updatedAt: credential.updatedAt,
  });
  await touchConfig();
}

export async function deleteBank(bankId: string): Promise<void> {
  await db.transaction("rw", db.banks, db.credentials, async () => {
    await db.banks.delete(bankId);
    const credentialIds = await db.credentials
      .where("bankId")
      .equals(bankId)
      .primaryKeys();
    await db.credentials.bulkDelete(credentialIds);
  });
  await touchConfig();
}

export async function deleteCredential(credentialId: string): Promise<void> {
  await db.credentials.delete(credentialId);
  await touchConfig();
}

export async function destroyVault(): Promise<void> {
  await db.transaction("rw", db.settings, db.banks, db.credentials, async () => {
    await db.settings.clear();
    await db.banks.clear();
    await db.credentials.clear();
  });
}

async function loadPayload(vaultKey: string): Promise<VaultPayload> {
  const [bankRows, credentialRows] = await Promise.all([db.banks.toArray(), db.credentials.toArray()]);

  const banks = await Promise.all(bankRows.map((row) => decryptBankRow(vaultKey, row)));
  const credentials = await Promise.all(
    credentialRows.map((row) => decryptCredentialRow(vaultKey, row))
  );

  return {
    banks: banks.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    credentials: credentials.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
  };
}

async function decryptBankRow(vaultKey: string, row: DbBankRecord): Promise<Bank> {
  return decryptWithVaultKey<Bank>(vaultKey, row.payload);
}

async function decryptCredentialRow(vaultKey: string, row: DbCredentialRecord): Promise<Credential> {
  return decryptWithVaultKey<Credential>(vaultKey, row.payload);
}

async function touchConfig(): Promise<void> {
  const config = await getVaultConfig();
  if (!config) {
    return;
  }

  await db.settings.put({
    id: "config",
    value: {
      ...config,
      updatedAt: new Date().toISOString(),
    },
  });
}
