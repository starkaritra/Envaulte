// Offline brand logos via simple-icons. We import ONLY the specific icons we use
// (named ESM imports are tree-shaken by Vite/Rollup, so the other ~3400 icons are
// never bundled). Nothing is fetched at runtime — this preserves Envaulte's
// zero-network / no-leak guarantee (a favicon request would reveal which
// banks/sites you store). Brands without a bundled logo fall back to a monogram.
import {
  siHdfcbank,
  siIcicibank,
  siAxisbank,
  siChase,
  siBankofamerica,
  siWellsfargo,
  siBarclays,
  siHsbc,
  siMonzo,
  siRevolut,
  siPaypal,
  siGoogle,
  siGithub,
  siApple,
  siNetflix,
  siFacebook,
  siInstagram,
  siX,
  siSpotify,
  siReddit,
  siDropbox,
  siDiscord,
  siSteam,
} from "simple-icons";

// simple-icons exposes each brand as { title, slug, path, hex, ... }. We only
// need the single SVG path (24x24 viewBox) to render the glyph.
export type BrandIcon = { path: string; title: string };

// Keyed by the lowercased catalog/group name so a group scaffolded from a preset
// (which copies the preset name) resolves without storing an extra field.
const BRAND_ICONS: Record<string, BrandIcon> = {
  "hdfc bank": siHdfcbank,
  "icici bank": siIcicibank,
  "axis bank": siAxisbank,
  chase: siChase,
  "bank of america": siBankofamerica,
  "wells fargo": siWellsfargo,
  barclays: siBarclays,
  hsbc: siHsbc,
  monzo: siMonzo,
  revolut: siRevolut,
  paypal: siPaypal,
  google: siGoogle,
  github: siGithub,
  apple: siApple,
  netflix: siNetflix,
  facebook: siFacebook,
  instagram: siInstagram,
  x: siX,
  spotify: siSpotify,
  reddit: siReddit,
  dropbox: siDropbox,
  discord: siDiscord,
  steam: siSteam,
};

/** Resolve a bundled brand logo by name, or undefined to fall back to a monogram. */
export function findBrandIcon(name: string): BrandIcon | undefined {
  return BRAND_ICONS[name.trim().toLowerCase()];
}
