# Envaulte Roadmap

Envaulte is a local-first, zero-knowledge personal vault. This roadmap reflects the current
**v3** architecture (Rust core + WASM, multi-frontend, end-to-end-encrypted sync) and the plan to
ship it as a **public product with rolling updates** across desktop and Android.

> Convention: the "why" behind each choice lives in `decisions.md` (ADRs, prefix `EV-NNN`). This
> file holds *what's next*. The release strategy is captured in **EV-023**.

---

## Shipped

### Core (v3 — Rust core, multi-frontend)
- Rust core with envelope-encryption key hierarchy + deterministic recovery (EV-012/13/14)
- Vault model + Automerge CRDT store (encrypted op-log) (EV-015)
- WASM build + JS/TS adapter, wired into Vite (EV-016)
- React UI rebuilt on the Rust core, with **profiles** (EV-017)
- Cloudflare zero-knowledge sync relay + client — *runs on local `wrangler dev` only so far* (EV-018)
- Tauri 2 **desktop** shell; builds `envaulte-desktop.exe` under MSVC (EV-019)

### Earlier crypto/data hardening (v2, carried into v3)
- Generalized `VaultGroup` + typed `VaultItem` model (EV-001)
- Argon2id key derivation with legacy read + upgrade-on-unlock (EV-002/004)
- Versioned crypto packets + AES-GCM AAD record binding (EV-003)
- Master password dropped from memory; inactivity auto-lock; clipboard auto-clear; strict CSP (EV-005/008)
- Encrypted export/import backups (EV-006)

### Frontend polish (v3)
- Dark/light theme, "modes" catalog, guided add flow (EV-020)
- framer-motion + sonner + lucide + offline Inter + glass design system (EV-021)
- Real brand logos bundled **offline** via simple-icons, monogram fallback (EV-022)

---

## Next up: Public product + rolling updates (see EV-023)

The goal: a public release you can install and use like a real product (desktop + **Android**),
with automatic updates for fixes/features. Work is phased so the riskiest, most-exposed items
(security) come first, and one-way doors are decided consciously.

### Phase 0 — Pre-release hardening (BLOCKERS — do before promoting publicly)
- **P0.1 Purge the leaked recovery key from git history — ✅ DONE (EV-024).** History on all
  branches was rewritten with `git filter-repo` to strip `.env`, `dist/`, and
  `tsconfig.app.tsbuildinfo`; verified the key is gone from every blob. The remote was then
  **deleted and recreated empty** and the clean history re-published (a complete server-side
  purge). *Remaining:* **rotation** — confirm no live vault still trusts the leaked v2 key (v3
  uses 24-word BIP39 phrases, so v3 vaults are unaffected). See EV-024/EV-007.
- **P0.2 Add a LICENSE — ✅ DONE (EV-025).** Chose **Apache-2.0** (permissive + explicit patent
  grant, best for adoption/portfolio). Added `LICENSE`, `NOTICE` (also carries the brand-logo
  trademark note → partially covers P0.5), package.json `license` field, and a README License section.
- **P0.3 Pick the final app identifier — ✅ DONE (EV-026).** Locked
  **`io.github.starkaritra.envaulte`** (GitHub-controlled namespace, $0, collision-free, safe for
  the Play one-way door). Set in `src-tauri/tauri.conf.json`.
- **P0.4 Threat model + security disclosures — ✅ DONE (EV-027).** Added `SECURITY.md` documenting
  the real v3 architecture, an honest "protects / does NOT protect against" threat model, a crypto
  summary, intended-use boundaries, and a "not third-party audited" note. Disclosure via **GitHub
  private vulnerability reporting** (maintainer must enable it under Settings → Code security).
  *Follow-up:* `architecture.md` is stale (still v2) and should be refreshed to v3.
- **P0.5 Brand-logo trademark note.** simple-icons artwork is CC0 but trademarks remain owners';
  keep the nominative-use note (EV-022) and consider a toggle to disable brand logos.

### Phase 1 — Android build (Tauri 2 mobile) — ✅ BUILDS & RUNS (EV-029)
The mobile entry point is already wired (`#[cfg_attr(mobile, tauri::mobile_entry_point)]`).
- **1.1 Toolchain ✅** — installed locally: Microsoft OpenJDK 17, Android SDK cmdline-tools,
  platform android-34, build-tools, **NDK 26.1.10909125**, cmake; Rust targets `aarch64-linux-android`
  (+armv7/x86_64/i686). Windows **Developer Mode** must be ON (Tauri symlinks the `.so` into the APK).
- **1.2 Init ✅** — `npm run tauri android init` generated `src-tauri/gen/android` (gitignored).
- **1.3 WebView validation ✅** — installed the debug APK on a real device (Android 16) and
  **created + unlocked a vault**: the memory-hard **Argon2id (64 MiB)** and the Rust-core WASM run
  fine in Android WebView. The #1 mobile risk is retired; no KDF down-tuning needed on this device.
- **1.4 Storage** — Dexie/IndexedDB works for create/unlock; still to do: request *persistent*
  storage + graceful eviction handling.
- **1.5 Mobile UX pass — IN PROGRESS.** Real-device finding: the desktop-first UI **needs a
  responsiveness + "app-like feel" overhaul** (safe-area insets, full-screen dialogs, touch targets,
  header stacking, app-like navigation, Android back button). This is the current work.
- **1.6 Signing:** generate a release keystore; store it **outside** the repo (and in CI secrets).

> **Local Android build recipe** (Windows, Developer Mode ON):
> ```powershell
> $env:JAVA_HOME="C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot"
> $env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
> $env:NDK_HOME="$env:ANDROID_HOME\ndk\26.1.10909125"; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
> npx tauri android build --debug --apk --target aarch64   # -> gen/android/.../app-universal-debug.apk
> adb install -r <that.apk>                                 # install on a USB-debugging device
> ```
- **1.7 Build:** `npm run tauri android build` → AAB (Play) / APK (sideload).

### Phase 2 — Production sync backend (optional for v1)
- *Open decision:* ship v1 **local-only** (smallest blast radius) vs deploy the Cloudflare Worker +
  D1 publicly (EV-018). If deploying: production `wrangler` config + custom domain, rate limiting,
  abuse protection, tightened CORS, and backups. Server stays zero-knowledge (ciphertext only).
- **Recommendation:** v1 local-only; sync as a fast-follow once the client is battle-tested.

### Phase 3 — Distribution + rolling updates
- **Desktop — ✅ DONE (EV-028).** `tauri-plugin-updater` wired with **signed** artifacts. On
  startup the app checks `releases/latest/download/latest.json`, and offers a one-tap "Update &
  restart" (see `src/lib/updater.ts`). Verified locally: a signed release build produced the MSI +
  NSIS installers **and** their `.sig` updater signatures. The minisign **public** key is embedded
  in `tauri.conf.json`; the **private** key + password are secrets (see "Owner action items" below).
- **Android:** chose the **$0 route (EV-028)** — GitHub Releases APK + an in-app update check
  (compare installed version to a GitHub-hosted manifest, prompt to download). Play deferred
  (needs the $25 account + privacy policy + review). *Pending Phase 1 Android build.*
- **Web/PWA (optional, easiest updates):** deploy `dist` as an installable PWA for instant rolling
  updates — complements the native apps. *Not started.*
- **Versioning:** semver, tag-driven (`vMAJOR.MINOR.PATCH`). App version now aligned at 0.3.0 across
  package.json / tauri.conf.json / Cargo.toml.

### Phase 4 — CI/CD + release automation
- **✅ Desktop pipeline DONE (EV-028):** `.github/workflows/release.yml` — on tag `v*` it builds
  Windows/macOS/Linux, builds the WASM core, signs updater artifacts, generates `latest.json`, and
  publishes a **draft** GitHub Release (maintainer publishes to roll the update out — the approval
  gate). YAML validated.
- *Pending:* add the Android build job (after Phase 1), and an automated changelog.

#### Owner action items to actually ship desktop updates
1. **Add two GitHub repository secrets** (Settings → Secrets and variables → Actions):
   `TAURI_SIGNING_PRIVATE_KEY` (contents of the generated `envaulte-updater.key`) and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. **Safeguard the key + password offline** — losing them
   means installed apps can no longer verify future updates (one-way door).
2. **Cut a release:** commit, then push a tag `vX.Y.Z` (matching the app version) → the workflow
   builds, signs, and drafts the release. Review the assets and **publish** the release.
3. Installed desktop apps then auto-detect and offer the update on next launch.

### Phase 5 — Product polish for the public
- Onboarding + empty states, robust error handling, accessibility, privacy policy page (Play
  requires one), issue templates + support channel, optional i18n.

---

## Open decisions to resolve when we pick this up
1. ~~**License**~~ — ✅ RESOLVED: Apache-2.0 (EV-025).
2. ~~**Final app identifier**~~ — ✅ RESOLVED: `io.github.starkaritra.envaulte` (EV-026).
3. ~~**Sync in v1?**~~ — ✅ RESOLVED: deploy the Cloudflare zero-knowledge relay (EV-030). Live at
   the URL in `.env.local` (`VITE_SYNC_URL`); QR pairing joins a device to the account.
4. **Distribution channels** (Play + GitHub Releases? add PWA?).
5. **Update mechanism per platform** (Tauri updater / Play / in-app).
6. **Argon2id params on mobile** (keep 64 MiB or a lighter mobile profile).

## Sync & sharing model (how it works today — see EV-030/EV-031)
- The **account** (one 24-word recovery phrase → one key hierarchy) is the sharing unit, **not the
  profile**. A device holds exactly one account; **pairing** (QR + PIN) links a new device to it.
- **All profiles of an account sync to all its devices** (the relay stores ciphertext keyed by the
  account public key; sync auto-adopts profiles). There is **no per-profile/per-device scoping** —
  that would be the long-term "Family/team sharing" feature below.

## Long term
- WebAuthn / passkey-assisted unlock
- Family/team vault sharing with explicit permission boundaries (per-profile keys + server ACL;
  the missing capability behind the EV-031 all-or-nothing note)
- TOTP/2FA generation, per-item history, richer search/tags
- Offline breach check (k-anonymity against a local dataset)
