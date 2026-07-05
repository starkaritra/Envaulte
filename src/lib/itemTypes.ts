import type { VaultField, VaultItemType } from "../types";

export const ITEM_TYPE_LABELS: Record<VaultItemType, string> = {
  login: "Login",
  card: "Payment card",
  bankAccount: "Bank account",
  pin: "PIN",
  secureNote: "Secure note",
  identity: "Identity",
};

// Default field skeletons per item type. `secret: true` fields are masked and
// support reveal-on-demand + clipboard auto-clear in the UI.
const TEMPLATES: Record<VaultItemType, VaultField[]> = {
  login: [
    { key: "Username", value: "", secret: false },
    { key: "Password", value: "", secret: true },
    { key: "TOTP secret", value: "", secret: true },
  ],
  card: [
    { key: "Cardholder", value: "", secret: false },
    { key: "Card number", value: "", secret: true },
    { key: "Expiry", value: "", secret: false },
    { key: "CVV", value: "", secret: true },
  ],
  bankAccount: [
    { key: "Account holder", value: "", secret: false },
    { key: "Account number", value: "", secret: true },
    { key: "IFSC / routing", value: "", secret: false },
    { key: "IBAN / SWIFT", value: "", secret: false },
  ],
  pin: [{ key: "PIN", value: "", secret: true }],
  secureNote: [],
  identity: [
    { key: "Full name", value: "", secret: false },
    { key: "Document number", value: "", secret: true },
  ],
};

export function templateFields(type: VaultItemType): VaultField[] {
  return TEMPLATES[type].map((field) => ({ ...field }));
}
