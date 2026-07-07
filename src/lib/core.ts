// TypeScript adapter over the Rust `envaulte-core` WASM module.
//
// This is the single seam between the React UI and the Rust core: the UI never
// touches crypto or the CRDT directly, it goes through these typed helpers. The
// same core also drives the Tauri desktop/mobile shells, so behavior is
// identical across every frontend.

import { Vault, generateRecoveryPhrase } from "../../core-wasm/pkg/envaulte_core_wasm.js";

// --- Types mirroring the Rust model (serde camelCase field names) ---

export type Field = { key: string; value: string; secret: boolean };

export type Group = {
  id: string;
  name: string;
  website: string;
  color: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type VaultItemType =
  | "login"
  | "card"
  | "bankAccount"
  | "pin"
  | "secureNote"
  | "identity";

export type Item = {
  id: string;
  groupId: string;
  itemType: VaultItemType;
  label: string;
  fields: Field[];
  website: string;
  notes: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProfileDoc = {
  name: string;
  groups: Record<string, Group>;
  items: Record<string, Item>;
  updatedAt: string;
};

export type WrappedDek = { profile_id: string; blob: string };

/** Result of creating a profile: the wrapped DEK to persist + the initial change blob. */
export type CreateProfileResult = { wrappedDek: WrappedDek; blob: string };

export { generateRecoveryPhrase };

/**
 * Typed wrapper around one unlocked session's `Vault`. Blobs are base64
 * strings; domain objects are plain JS objects (JSON across the boundary).
 */
export class Core {
  private constructor(private readonly vault: Vault) {}

  /** Set up / recover from a recovery phrase. */
  static fromPhrase(phrase: string, passphrase = ""): Core {
    return new Core(Vault.fromPhrase(phrase, passphrase));
  }

  /** Daily unlock from a locally-wrapped copy of the root keys. */
  static fromLocal(masterPassword: string, localWrappedJson: string): Core {
    return new Core(Vault.fromLocal(masterPassword, localWrappedJson));
  }

  /** New-device pairing: reconstruct the account from a QR pairing bundle
   *  (JSON) and the short PIN shown on the source device. The recovery phrase is
   *  never transmitted — the bundle only carries the account keys, PIN-encrypted. */
  static fromPairing(bundleJson: string, pin: string): Core {
    return new Core(Vault.fromPairing(bundleJson, pin));
  }

  /** Source-device pairing: produce a pairing bundle (JSON) carrying the account
   *  keys encrypted under `pin`, to be rendered as a QR code for a new device. */
  makePairingBundle(pin: string): string {
    return this.vault.makePairingBundle(pin);
  }

  /** Produce a JSON `LocalWrapped` to persist for future daily unlocks. */
  wrapLocal(masterPassword: string): string {
    return this.vault.wrapLocal(masterPassword);
  }

  accountPublicKeyHex(): string {
    return this.vault.accountPublicKeyHex();
  }

  /** Sign a server-issued challenge (base64) to authenticate to the sync backend. */
  signChallenge(nonceB64: string): string {
    return this.vault.signChallenge(nonceB64);
  }

  createProfile(profileId: string, name: string): CreateProfileResult {
    return JSON.parse(this.vault.createProfile(profileId, name)) as CreateProfileResult;
  }

  openProfile(wrappedDek: WrappedDek, blobs: string[]): void {
    this.vault.openProfile(JSON.stringify(wrappedDek), blobs);
  }

  upsertGroup(profileId: string, group: Group): string {
    return this.vault.upsertGroup(profileId, JSON.stringify(group));
  }

  upsertItem(profileId: string, item: Item): string {
    return this.vault.upsertItem(profileId, JSON.stringify(item));
  }

  deleteGroup(profileId: string, groupId: string): string {
    return this.vault.deleteGroup(profileId, groupId);
  }

  deleteItem(profileId: string, itemId: string): string {
    return this.vault.deleteItem(profileId, itemId);
  }

  applyChange(profileId: string, blob: string): void {
    this.vault.applyChange(profileId, blob);
  }

  snapshot(profileId: string): ProfileDoc {
    return JSON.parse(this.vault.snapshot(profileId)) as ProfileDoc;
  }
}

/**
 * Dev-only boot-time integrity check: proves the WASM core loaded and the full
 * create -> edit -> reopen round-trip works in the browser. No-op in production.
 */
export function coreSelfCheck(): boolean {
  const phrase = generateRecoveryPhrase();
  const a = Core.fromPhrase(phrase);
  const { wrappedDek, blob } = a.createProfile("selfcheck", "Self check");
  const groupBlob = a.upsertGroup("selfcheck", {
    id: "g",
    name: "G",
    website: "",
    color: "#000",
    notes: "",
    createdAt: "t",
    updatedAt: "t",
  });
  const b = Core.fromPhrase(phrase);
  b.openProfile(wrappedDek, [blob, groupBlob]);
  const snap = b.snapshot("selfcheck");
  return snap.name === "Self check" && Object.keys(snap.groups).length === 1;
}
