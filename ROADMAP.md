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

### Phase 1 — Android build (Tauri 2 mobile)
The mobile entry point is already wired (`#[cfg_attr(mobile, tauri::mobile_entry_point)]`).
- **1.1 Toolchain:** Android Studio (SDK + NDK), JDK 17, `ANDROID_HOME`/`NDK_HOME`; add Rust
  targets `aarch64-linux-android`, `armv7-linux-androideabi`, `x86_64-linux-android` (emulator).
- **1.2 Init:** `npm run tauri android init` → generates the Gradle project under `src-tauri/gen/android`.
- **1.3 WebView validation:** confirm both WASM payloads (hash-wasm **Argon2id** + the Rust core
  wasm) run in Android System WebView (Chromium; `wasm-unsafe-eval` CSP applies). **Risk:** the
  64 MiB memory-hard Argon2id may be slow or OOM on low-end phones — tune KDF params per platform
  (params are already per-packet, EV-002, so this is safe to vary).
- **1.4 Storage:** verify Dexie/IndexedDB persistence in WebView; request persistent storage; handle
  eviction gracefully.
- **1.5 Mobile UX pass:** the UI is desktop-first — do a responsive audit (layout, touch targets,
  safe-area insets, Android back button, on-screen keyboard). Re-verify auto-lock/clipboard/CSP on mobile.
- **1.6 Signing:** generate a release keystore; store it **outside** the repo (and in CI secrets).
- **1.7 Build:** `npm run tauri android build` → AAB (Play) / APK (sideload).

### Phase 2 — Production sync backend (optional for v1)
- *Open decision:* ship v1 **local-only** (smallest blast radius) vs deploy the Cloudflare Worker +
  D1 publicly (EV-018). If deploying: production `wrangler` config + custom domain, rate limiting,
  abuse protection, tightened CORS, and backups. Server stays zero-knowledge (ciphertext only).
- **Recommendation:** v1 local-only; sync as a fast-follow once the client is battle-tested.

### Phase 3 — Distribution + rolling updates
- **Desktop:** `tauri-plugin-updater` with **signed** artifacts on GitHub Releases → silent
  auto-update. Generate + safeguard the updater signing key.
- **Android:** Google Play (one-time $25 dev account, store listing, **privacy policy required**,
  review) → auto-updates. Alternatives: GitHub Releases APK + in-app update check; F-Droid (reproducible builds).
- **Web/PWA (optional, easiest updates):** deploy `dist` as an installable PWA (Cloudflare Pages /
  GitHub Pages) for instant rolling updates — complements the native apps.
- **Versioning:** semver, tag-driven (`vMAJOR.MINOR.PATCH`).

### Phase 4 — CI/CD + release automation
- GitHub Actions: on tag `v*`, build desktop (Windows/macOS/Linux) + Android, sign, generate updater
  manifests, and publish a GitHub Release with artifacts. Signing keys via GitHub Secrets.
- Automated changelog from conventional-commit messages.

### Phase 5 — Product polish for the public
- Onboarding + empty states, robust error handling, accessibility, privacy policy page (Play
  requires one), issue templates + support channel, optional i18n.

---

## Open decisions to resolve when we pick this up
1. ~~**License**~~ — ✅ RESOLVED: Apache-2.0 (EV-025).
2. ~~**Final app identifier**~~ — ✅ RESOLVED: `io.github.starkaritra.envaulte` (EV-026).
3. **Sync in v1?** local-only vs deploy Cloudflare Worker.
4. **Distribution channels** (Play + GitHub Releases? add PWA?).
5. **Update mechanism per platform** (Tauri updater / Play / in-app).
6. **Argon2id params on mobile** (keep 64 MiB or a lighter mobile profile).

## Long term
- WebAuthn / passkey-assisted unlock
- Family/team vault sharing with explicit permission boundaries
- TOTP/2FA generation, per-item history, richer search/tags
- Offline breach check (k-anonymity against a local dataset)
