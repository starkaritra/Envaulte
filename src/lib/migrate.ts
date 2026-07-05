import type {
  LegacyBank,
  LegacyCredential,
  VaultGroup,
  VaultItem,
  VaultItemType,
} from "../types";

// Heuristic classification of a legacy credential into a generalized item type.
// v1 only ever produced login-style records, but a user may have stored a PIN
// or card number in the `secret` field, so we make a best-effort guess and keep
// every original value (nothing is dropped).
function classify(cred: LegacyCredential): VaultItemType {
  const label = cred.label.toLowerCase();
  const digitsOnly = /^[0-9]{3,}$/.test(cred.secret.replace(/[\s-]/g, ""));
  if (/\bpin\b/.test(label) && digitsOnly) return "pin";
  if (/(card|debit|credit|visa|master)/.test(label)) return "card";
  if (/(account|iban|routing|swift|ifsc)/.test(label)) return "bankAccount";
  if (!cred.username && cred.notes && !cred.secret) return "secureNote";
  return "login";
}

export function migrateBank(bank: LegacyBank): VaultGroup {
  return {
    id: bank.id,
    name: bank.name,
    website: bank.website,
    color: bank.color,
    notes: bank.notes,
    createdAt: bank.updatedAt,
    updatedAt: bank.updatedAt,
  };
}

export function migrateCredential(cred: LegacyCredential): VaultItem {
  const type = classify(cred);
  const secretFieldKey =
    type === "pin" ? "PIN" : type === "card" ? "Card number" : "Password";

  const fields = [
    cred.username ? { key: "Username", value: cred.username, secret: false } : null,
    cred.secret ? { key: secretFieldKey, value: cred.secret, secret: true } : null,
  ].filter((field): field is NonNullable<typeof field> => field !== null);

  return {
    id: cred.id,
    groupId: cred.bankId,
    type,
    label: cred.label,
    fields,
    website: cred.website,
    notes: cred.notes,
    favorite: false,
    createdAt: cred.updatedAt,
    updatedAt: cred.updatedAt,
  };
}

/** True when a decrypted group record is still in the legacy `Bank` shape. */
export function isLegacyBank(value: unknown): value is LegacyBank {
  return (
    typeof value === "object" &&
    value !== null &&
    !("createdAt" in value) &&
    "name" in value
  );
}

/** True when a decrypted item record is still in the legacy `Credential` shape. */
export function isLegacyCredential(value: unknown): value is LegacyCredential {
  return (
    typeof value === "object" &&
    value !== null &&
    "bankId" in value &&
    !("fields" in value)
  );
}
