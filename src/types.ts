// Domain + persistence types for Envaulte.
//
// Backward-compat note: the on-disk IndexedDB tables are still named `banks` and
// `credentials` (see db.ts) so that vaults created by v1 open without data loss.
// Internally we treat them as generalized "groups" and "items". A group is any
// container (a bank, a service, a category); an item is any secret record.

export type VaultItemType =
  | "login"
  | "card"
  | "bankAccount"
  | "pin"
  | "secureNote"
  | "identity";

/** A single typed field inside an item. `secret` fields are masked + reveal-on-demand. */
export type VaultField = {
  key: string;
  value: string;
  secret: boolean;
};

/** A container that groups items (generalization of the old `Bank`). */
export type VaultGroup = {
  id: string;
  name: string;
  website: string;
  color: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

/** A secret record (generalization of the old `Credential`). */
export type VaultItem = {
  id: string;
  groupId: string;
  type: VaultItemType;
  label: string;
  fields: VaultField[];
  website: string;
  notes: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

// --- Legacy v1 domain shapes (read-only, used only during migration) ---

export type LegacyBank = {
  id: string;
  name: string;
  website: string;
  color: string;
  notes: string;
  updatedAt: string;
};

export type LegacyCredential = {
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
  groups: VaultGroup[];
  items: VaultItem[];
};

// --- Cryptography ---

/** Key-derivation descriptor. Stored inside secret-wrapping packets so that
 *  changing default parameters never makes existing vaults unreadable. */
export type Pbkdf2Kdf = {
  alg: "PBKDF2";
  hash: "SHA-256";
  iterations: number;
  salt: string;
};

export type Argon2Kdf = {
  alg: "Argon2id";
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  salt: string;
};

export type WrapKdf = Pbkdf2Kdf | Argon2Kdf;

/**
 * Encrypted blob. `v: 2` is the current format; packets missing `v`/`kdf` are
 * legacy v1 and are still decryptable.
 *   - Secret-wrapping packets (master-key, recovery-key) carry `kdf`.
 *   - Vault-key record packets omit `kdf` and (in v2) authenticate an AAD tag.
 */
export type EncryptedPacket = {
  v?: number;
  iv: string;
  ciphertext: string;
  kdf?: WrapKdf;

  // Legacy v1 fields (kept so old blobs remain readable).
  version?: number;
  iterations?: number;
  salt?: string;
};

export type DbSetting = {
  id: "config" | "master-key" | "recovery-key";
  value: VaultConfig | EncryptedPacket;
};

/** Physical `banks` table row (holds an encrypted VaultGroup, or legacy Bank). */
export type DbGroupRecord = {
  id: string;
  payload: EncryptedPacket;
  updatedAt: string;
};

/** Physical `credentials` table row (holds an encrypted VaultItem, or legacy Credential).
 *  `bankId` is retained as the physical index column and maps to `groupId`. */
export type DbItemRecord = {
  id: string;
  bankId: string;
  payload: EncryptedPacket;
  updatedAt: string;
};

export type VaultConfig = {
  /** 2 = legacy bank/credential content; 3 = generalized VaultItem content. */
  version: 2 | 3;
  createdAt: string;
  updatedAt: string;
  recoveryKeyHint: string;
  storageEngine: "indexeddb";
  /** KDF used to wrap the master key; upgraded opportunistically on unlock. */
  kdfAlg?: "PBKDF2" | "Argon2id";
};

/** In-memory session. The master password is intentionally NOT retained. */
export type VaultSession = {
  vaultKey: string;
};

export type UnlockResult = {
  session: VaultSession;
  payload: VaultPayload;
};
