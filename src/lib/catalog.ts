import type { VaultField, VaultItemType } from "../types";

// Mode catalog: curated "modes" layered on the Profile -> Group -> Item model.
// Picking a preset scaffolds a brand-colored group + a pre-typed item. Brand
// colors drive the tiles; real logos (when available) are bundled OFFLINE via
// simple-icons (see lib/brandIcons.ts) and never fetched over the network, so we
// don't leak which banks/sites you use. Brands without a bundled logo fall back
// to a colored monogram.

export type CatalogPreset = { name: string; domain?: string; color: string };

export type CatalogMode = {
  id: string;
  label: string;
  description: string;
  /** Emoji glyph used on the mode card (no icon fonts / network). */
  glyph: string;
  /** Accent color for simple modes (presetless). */
  color: string;
  itemType: VaultItemType;
  /** For simple modes, the category group to file items under. */
  groupName?: string;
  presets?: CatalogPreset[];
  /** Template fields pre-added to the new item. */
  fields: () => VaultField[];
};

const f = (key: string, secret = false): VaultField => ({ key, value: "", secret });

const BANKS: CatalogPreset[] = [
  { name: "HDFC Bank", domain: "hdfcbank.com", color: "#004c8f" },
  { name: "ICICI Bank", domain: "icicibank.com", color: "#b02a30" },
  { name: "State Bank of India", domain: "onlinesbi.sbi", color: "#22409a" },
  { name: "Axis Bank", domain: "axisbank.com", color: "#97144d" },
  { name: "Kotak Mahindra", domain: "kotak.com", color: "#ed1c24" },
  { name: "Chase", domain: "chase.com", color: "#117aca" },
  { name: "Bank of America", domain: "bankofamerica.com", color: "#e11b22" },
  { name: "Wells Fargo", domain: "wellsfargo.com", color: "#d71e28" },
  { name: "Citi", domain: "citi.com", color: "#056dae" },
  { name: "Barclays", domain: "barclays.co.uk", color: "#00aeef" },
  { name: "HSBC", domain: "hsbc.com", color: "#db0011" },
  { name: "Monzo", domain: "monzo.com", color: "#ff3464" },
  { name: "Revolut", domain: "revolut.com", color: "#0666eb" },
  { name: "PayPal", domain: "paypal.com", color: "#003087" },
];

const SITES: CatalogPreset[] = [
  { name: "Google", domain: "google.com", color: "#4285f4" },
  { name: "GitHub", domain: "github.com", color: "#6e5494" },
  { name: "Microsoft", domain: "microsoft.com", color: "#00a4ef" },
  { name: "Apple", domain: "apple.com", color: "#555555" },
  { name: "Amazon", domain: "amazon.com", color: "#ff9900" },
  { name: "Netflix", domain: "netflix.com", color: "#e50914" },
  { name: "Facebook", domain: "facebook.com", color: "#1877f2" },
  { name: "Instagram", domain: "instagram.com", color: "#e1306c" },
  { name: "X", domain: "x.com", color: "#1da1f2" },
  { name: "LinkedIn", domain: "linkedin.com", color: "#0a66c2" },
  { name: "Spotify", domain: "spotify.com", color: "#1db954" },
  { name: "Reddit", domain: "reddit.com", color: "#ff4500" },
  { name: "Dropbox", domain: "dropbox.com", color: "#0061ff" },
  { name: "Slack", domain: "slack.com", color: "#4a154b" },
  { name: "Discord", domain: "discord.com", color: "#5865f2" },
  { name: "Steam", domain: "steampowered.com", color: "#1b2838" },
];

export const MODES: CatalogMode[] = [
  {
    id: "finance",
    label: "Finance",
    description: "Bank accounts, cards & net-banking for popular banks.",
    glyph: "🏦",
    color: "#0b5d55",
    itemType: "bankAccount",
    presets: BANKS,
    fields: () => [
      f("Account holder"),
      f("Account number", true),
      f("IFSC / routing"),
      f("Net-banking username"),
      f("Net-banking password", true),
      f("Debit card number", true),
      f("Card PIN", true),
    ],
  },
  {
    id: "sites",
    label: "Site logins",
    description: "Passwords & 2FA for popular websites and apps.",
    glyph: "🔐",
    color: "#12b3a0",
    itemType: "login",
    presets: SITES,
    fields: () => [f("Username"), f("Password", true), f("TOTP secret", true)],
  },
  {
    id: "identity",
    label: "Identity",
    description: "Passport, license & national ID documents.",
    glyph: "🪪",
    color: "#6d5dfc",
    itemType: "identity",
    groupName: "Identity",
    fields: () => [f("Full name"), f("Document number", true), f("Expiry")],
  },
  {
    id: "notes",
    label: "Secure notes",
    description: "Free-form private notes, encrypted.",
    glyph: "📝",
    color: "#c98a2b",
    itemType: "secureNote",
    groupName: "Secure Notes",
    fields: () => [],
  },
  {
    id: "wifi",
    label: "Wi-Fi",
    description: "Network names and passwords.",
    glyph: "📶",
    color: "#2b9cc9",
    itemType: "login",
    groupName: "Wi-Fi",
    fields: () => [f("Network (SSID)"), f("Password", true)],
  },
  {
    id: "crypto",
    label: "Crypto wallet",
    description: "Seed phrases, keys & wallet addresses.",
    glyph: "🪙",
    color: "#c9a227",
    itemType: "secureNote",
    groupName: "Crypto",
    fields: () => [f("Wallet"), f("Address"), f("Seed phrase", true), f("Private key", true)],
  },
];

export function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
