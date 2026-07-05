export type Bank = {
  id: string;
  name: string;
  website: string;
  color: string;
  notes: string;
  updatedAt: string;
};

export type Credential = {
  id: string;
  bankId: string;
  label: string;
  username: string;
  secret: string;
  website: string;
  notes: string;
  updatedAt: string;
};

export type VaultPayload = {
  banks: Bank[];
  credentials: Credential[];
};

export type EncryptedPacket = {
  version: number;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

export type DbSetting = {
  id: "config" | "master-key" | "recovery-key";
  value: VaultConfig | EncryptedPacket;
};

export type DbBankRecord = {
  id: string;
  payload: EncryptedPacket;
  updatedAt: string;
};

export type DbCredentialRecord = {
  id: string;
  bankId: string;
  payload: EncryptedPacket;
  updatedAt: string;
};

export type VaultConfig = {
  version: 2;
  createdAt: string;
  updatedAt: string;
  recoveryKeyHint: string;
  storageEngine: "indexeddb";
};

export type VaultSession = {
  masterPassword: string;
  vaultKey: string;
};

export type UnlockResult = {
  session: VaultSession;
  payload: VaultPayload;
};
