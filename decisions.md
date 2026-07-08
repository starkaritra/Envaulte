# Envaulte — Decision Log

Architecture Decision Records. Anchors are immutable; superseding keeps the anchor and
changes the title/status. Prefix: `EV-NNN`.

---

## [EV-001] Rebrand bank-vault → Envaulte and generalize the data model
- Date: 2026-07-05
- Status: accepted
- Context: The project was a bank-only credential store (`Bank`/`Credential`), but the goal is a
  general vault for passwords, PINs, cards, bank details, notes, and identities.
- Options considered:
  - Keep bank-centric model — pro: no migration; con: doesn't meet the stated goal, forces users
    to shoehorn cards/PINs/notes into a "credential".
  - Generalize to `VaultGroup` + typed `VaultItem` with dynamic fields — pro: covers every secret
    type, extensible; con: requires a data migration.
- Decision: Generalize. `VaultGroup` (container) + `VaultItem { type, fields[] }` with a type
  discriminator (`login|card|bankAccount|pin|secureNote|identity`). Package renamed to `envaulte`.
- Rationale: Directly satisfies the north-star (a general personal-secrets vault) and leaves room
  for new item types by adding a field template only.
- Consequences: Needs lossless migration (EV-005). Physical IndexedDB table names kept for safety.
- Links: src/types.ts, src/lib/itemTypes.ts, src/components/ItemEditor.tsx

## [EV-002] Argon2id replaces PBKDF2 for password-based key derivation
- Date: 2026-07-05
- Status: accepted
- Context: v1 derived the wrap key with PBKDF2-SHA256 @ 250k iterations — below the OWASP 2023
  floor (600k) and not memory-hard, so cheap to attack on GPUs/ASICs.
- Options considered:
  - Raise PBKDF2 iterations to 600k — pro: no new dep; con: still GPU-friendly, not memory-hard.
  - Argon2id via `hash-wasm` (WASM, offline, $0) — pro: memory-hard, OWASP-recommended; con: adds
    a dependency and ~1s derivation cost.
- Decision: Argon2id (64 MiB, t=3, p=1) via hash-wasm. Parameters are stored per-packet.
- Rationale: Memory-hardness is the single biggest lever against offline cracking; storing params
  per-packet means we can raise them later without locking out old vaults.
- Consequences: Legacy PBKDF2 packets remain decryptable (read path kept); on unlock the master
  key is transparently re-wrapped with Argon2id (EV-004).
- Links: src/lib/crypto.ts (deriveWrapKey, wrapSecret, needsRewrap)

## [EV-003] Versioned, self-describing crypto packets + AES-GCM AAD binding
- Date: 2026-07-05
- Status: accepted
- Context: v1's `EncryptedPacket` was overloaded (password-wrap used real salt/iters; record-encrypt
  faked `iterations:1, salt:""`), and records had no binding to their identity — an attacker with
  DB write access could swap or relocate ciphertext blobs undetected.
- Options considered:
  - Keep flat packet — con: ambiguous, no tamper-evidence for relocation.
  - Add a `kdf` descriptor + AES-GCM AAD tying each record to `type:id` — pro: self-describing,
    detects relocation; con: slightly larger packets.
- Decision: `EncryptedPacket.v=2` carries an optional `kdf` union (`PBKDF2|Argon2id`); record
  ciphertext authenticates an AAD of `group:<id>` / `item:<id>`.
- Rationale: Cryptographically binds ciphertext to its slot; makes the format future-proof.
- Consequences: v1 blobs (no AAD) still open via a single no-AAD fallback in `decryptWithVaultKey`;
  tampered v2 blobs fail both paths and throw.
- Links: src/lib/crypto.ts (encryptWithVaultKey/decryptWithVaultKey), tests/crypto.test.ts

## [EV-004] Upgrade-on-unlock (no data loss migration strategy)
- Date: 2026-07-05
- Status: accepted
- Context: Existing vaults live in the browser's IndexedDB (`bank-vault-db`), not the repo. Hard
  constraint from owner: no data loss.
- Decision: All migrations happen at unlock time in the repository layer (the only point holding
  the vault key): (a) re-wrap the master key with Argon2id if `needsRewrap`; (b) convert legacy
  `Bank`/`Credential` records to `VaultGroup`/`VaultItem` and re-save with AAD; (c) bump
  `config.version` 2→3. The IndexedDB name and physical table names (`banks`,`credentials`) are
  unchanged.
- Rationale: Opening a v1 vault silently upgrades it in place with zero user action and zero loss.
- Consequences: Migration is idempotent and one-shot (guarded by record shape + config.version).
- Links: src/lib/repository.ts (unlockVault, loadPayload, persistMigration), src/lib/migrate.ts

## [EV-005] Session hardening: drop master password, auto-lock, clipboard clear, CSP
- Date: 2026-07-05
- Status: accepted
- Context: v1 kept the master password in memory for the whole session, never auto-locked, copied
  secrets to the clipboard indefinitely, and shipped with no CSP (XSS = full key compromise).
- Decision:
  - `VaultSession` no longer stores the master password — it is discarded after deriving the vault
    key on unlock.
  - Inactivity auto-lock (5 min default) clears the in-memory vault key.
  - Secret copy uses `copyWithAutoClear` (clears clipboard after 20s).
  - Strict Content-Security-Policy meta in index.html.
- Rationale: Shrinks the in-memory and on-clipboard exposure window and hardens against XSS.
- Consequences: Reveal/copy are per-field; a real backend or Tauri packaging (future) would add
  response-header CSP and OS keychain integration.
- Links: src/types.ts (VaultSession), src/hooks/useAutoLock.ts, src/lib/security.ts, index.html

## [EV-006] Encrypted export/import for portable backups
- Date: 2026-07-05
- Status: accepted
- Context: Data was tied to a single browser profile with no backup path (a roadmap gap).
- Decision: Export serializes the decrypted payload and re-encrypts it under a user-chosen backup
  passphrase (same Argon2id + AES-GCM), downloaded as `envaulte-backup-*.json`. Import decrypts and
  merges (imported wins on id clash).
- Rationale: Portability + disaster recovery without ever writing plaintext to disk.
- Consequences: Backup passphrase strength is the user's responsibility; magic + version guard the
  file format for future migration.
- Links: src/lib/backup.ts, src/components/BackupDialog.tsx

## [EV-007] Committed secret leak remediation
- Date: 2026-07-05
- Status: accepted
- Context: A live recovery key was committed in a tracked `.env` (never read by code); `dist/` and
  `*.tsbuildinfo` were also tracked.
- Decision: Untrack and delete `.env`, untrack build artifacts, harden `.gitignore`.
- Rationale: Stop ongoing exposure and repo noise.
- Consequences: ONE-WAY DOOR — the key remains in git history (initial commit + `v1` branch).
  Owner must (a) rewrite history to purge it and (b) rotate by resetting the master password /
  recreating the recovery key. Flagged for owner action.
  **RESOLVED (a) on 2026-07-07 — see EV-024:** history purged via `git filter-repo` + full remote
  delete/recreate. (b) rotation still owed.
- Links: .gitignore, commit "chore(security): untrack leaked .env...", EV-024 (executed purge)

## [EV-008] CSP must allow 'wasm-unsafe-eval' for Argon2id
- Date: 2026-07-05
- Status: accepted
- Context: After adding a strict `<meta>` CSP (EV-005), vault creation failed with a generic
"Unable to unlock". Root cause: `hash-wasm` instantiates Argon2id via `WebAssembly.instantiate`
on an embedded binary, and browsers block WASM compilation unless the CSP `script-src` grants
`'wasm-unsafe-eval'` (or the broader `'unsafe-eval'`).
- Options considered:
- Drop the CSP — con: reopens XSS exposure, unacceptable for a vault.
- Add `'unsafe-eval'` — pro: works; con: also enables `eval()`, far too broad.
- Add `'wasm-unsafe-eval'` — pro: enables WASM compilation only, minimal grant.
- Decision: Add `'wasm-unsafe-eval'` to `script-src`. Also removed `frame-ancestors` from the meta
CSP (ignored there; belongs in an HTTP header for a future deployment/Tauri build) and made
create failures surface the real error instead of "wrong password".
- Rationale: Keeps the strict CSP while unblocking the memory-hard KDF.
- Consequences: Verified end-to-end with a Playwright create-vault smoke test (`npm run smoke`)
that asserts the recovery dialog appears and no CSP/WASM console violations occur.
- Links: index.html, src/App.tsx (handleUnlock error surfacing), scripts/smoke-create.mjs

## [EV-009] Architectural pivot to a Rust-core, multi-frontend, zero-knowledge-sync platform (v3)
- Date: 2026-07-05
- Status: accepted
- Context: Owner needs a lightweight app for BOTH desktop and mobile, with profiles whose secrets
  are created on one device and seen on the other. The v2 design (React + IndexedDB, pure local)
  cannot share data across devices — IndexedDB is per-device — and React-only doesn't package
  cleanly to mobile. Owner is open to a total pivot away from React/IndexedDB.
- Options considered:
  - A — Rust core + Tauri 2 (desktop+mobile) + WASM PWA, E2E zero-knowledge CRDT sync. Pros: one
    logic core reused across all faces, tiny binaries, keeps the React UI, standout privacy story.
    Cons: introduces Rust + a backend + more moving parts.
  - B — Flutter single codebase + Supabase E2E sync. Pros: fast polished mobile, owner knows
    Flutter/Supabase (Convo). Cons: discards React work, reimplements crypto.
  - C — Keep React as an installable PWA + sync via the user's own cloud (Drive/Dropbox). Pros:
    truly $0, no backend of ours. Cons: coarse whole-file sync, OAuth friction, weak native feel.
- Decision: Option A.
  - Workspace: `core/` (Rust: crypto + model + CRDT + sync client), `core-wasm/` (wasm-pack build),
    `app/` (shared React UI), `shells/desktop` + `shells/mobile` (Tauri 2), `server/` (zero-knowledge
    blob relay).
  - Data model: `Profile -> Group -> Item`; each profile is its own CRDT document with its own data
    key (independently unlockable/shareable).
  - Storage at rest: SQLCipher (native) / encrypted IndexedDB (web) — both store only encrypted
    CRDT change-logs.
  - Sync: encrypted op-log. CRDT changes are AES-GCM-encrypted with the profile key and pushed as
    opaque blobs; peers pull, decrypt locally, and merge conflict-free. Server sees only ciphertext.
  - Onboarding: QR device-pairing (credentials encrypted under a short PIN shown on the source device).
  - Unlock: master password OR device biometric/passkey (key held in OS keychain).
  - Migration: the existing v2 IndexedDB vault imports as the "Default" profile on first launch.
- Rationale: Reuses the React investment and existing Argon2id/AES-GCM design, gives genuinely
  lightweight desktop+mobile from one core, and the zero-knowledge sync is the strongest portfolio
  piece (privacy-first edge, Rust/WASM).
- Consequences: Adds Rust toolchain, a CRDT dependency, and a $0 backend. CRDT library and backend
  provider are the next decisions (EV-011). This supersedes the "pure local-only" framing of v2 but
  NOT its crypto primitives, which are carried into the Rust core.
- Links: README.md (v2), architecture.md, plan.md

## [EV-010] Zero-knowledge account identity + recovery model
- Date: 2026-07-05
- Status: accepted
- Context: Cross-device sync needs an account to group a user's encrypted blobs, but recovery in a
  zero-knowledge system splits into two layers: (1) account ACCESS (authenticate + download
  ciphertext) and (2) data DECRYPTION. The server can assist layer 1 only; layer 2 always requires
  an off-device secret and is therefore identical across all account models.
- Options considered:
  - PII-free keypair account + BIP39 recovery phrase — pro: no PII/email, one phrase derives BOTH
    the account identity key and the root data key, cross-platform, no server in recovery; con:
    lose all devices AND the phrase => unrecoverable (unavoidable for true zero-knowledge).
  - Email + password — pro: familiar reset UX; con: adds PII + attack surface, and email reset
    recovers only the account, never the data — a false sense of recovery.
  - Passkey/WebAuthn identity — pro: phishing-resistant; con: cross-ecosystem recovery is rough,
    data-layer recovery still needed.
- Decision: PII-free key-based account. On first run generate an Ed25519 keypair (the account IS
  the keypair; backend auth = signed challenge, no email/password server-side). A BIP39-style
  recovery phrase deterministically derives both the account identity key and the root data key.
  Any still-paired device can reset the master password and provision new devices, covering the
  common case; the phrase covers the all-devices-lost case.
- Rationale: Strictly better privacy than email with equal data-loss safety; unifies both recovery
  layers into a single transcribable, checksummed artifact with zero server involvement.
- Consequences: Replaces the v2 hex recovery key with a word phrase (migration provides one on
  upgrade). Future: Shamir social recovery (K-of-N shares) and emergency/dead-man's access.
- Links: EV-009, architecture.md, plan.md

## [EV-011] CRDT library = Automerge; backend = Cloudflare Workers + D1/R2
- Date: 2026-07-05
- Status: accepted
- Context: v3 (EV-009) needs a conflict-free merge engine in the Rust core and a $0 zero-knowledge
  blob relay.
- Options considered:
  - CRDT: Automerge (mature, Rust-native, JSON-like doc maps onto Profile/Group/Item; heavier per
    change) vs Loro (faster, smaller encoding, newer/less battle-tested).
  - Backend: Cloudflare Workers + D1 + R2 (generous $0, edge, ideal for a dumb ciphertext store,
    no cold starts) vs Supabase (familiar, but its auth wants email/PII, fighting EV-010).
- Decision: Automerge + Cloudflare Workers/D1/R2.
- Rationale: Automerge is the defensible, well-documented choice whose document model matches our
  data tree; Cloudflare matches the "server is a dumb encrypted-blob store" design and the PII-free
  account model far better than Supabase's account machinery.
- Consequences: Sync protocol = per-profile encrypted Automerge change blobs stored/fetched by
  (accountPubKey, profileId, changeHash). Loro remains a documented fallback if Automerge byte-size
  becomes a problem.
- Links: EV-009, EV-010, plan.md

## [EV-012] Key hierarchy (envelope encryption + deterministic recovery)
- Date: 2026-07-05
- Status: accepted
- Context: v3 needs a concrete key hierarchy that supports per-device unlock, per-profile sharing,
  zero-knowledge sync, and the EV-010 recovery model.
- Decision:
  - Recovery phrase (BIP39, 24 words) is the cold root. Its seed, via HKDF with distinct info
    labels, derives (a) the Account Ed25519 keypair (backend auth by signed challenge) and (b) the
    Root Master Key (RMK, 256-bit). RMK never leaves the device.
  - RMK wraps a random per-profile Data Encryption Key (DEK). Each profile's Automerge change-log
    is encrypted with its DEK (AES-256-GCM).
  - Daily unlock: master password -> Argon2id -> Device Unlock Key wraps a local copy of {RMK,
    account key}; or biometric releases the local RMK via the OS keychain. Changing the master
    password re-wraps the local copy only (no data re-encryption, no peer impact).
  - Device pairing: a QR carries {RMK, account keypair} encrypted under a short PIN shown on the
    source device. The recovery phrase is never transmitted during pairing (stays cold).
  - Sync/server: stores only {accountPubKey, profileId, changeHash -> encrypted blob}.
- Rationale: Standard KMS-style root->DEK envelope encryption fused with deterministic derivation;
  enables password change, per-profile sharing, and per-profile key rotation without touching
  other profiles, while keeping the server zero-knowledge.
- Consequences: RMK is deterministic from the phrase, so rotating the RMK itself needs a new phrase;
  profile-level DEK rotation covers realistic compromise cases (accepted prototype trade-off).
- Links: EV-009, EV-010, EV-011, plan.md

## [EV-013] Rust core built + toolchain: GNU on Windows for the platform-agnostic core
- Date: 2026-07-05
- Status: accepted
- Context: First v3 slice — the `core/` crate implementing EV-012. No Visual Studio was installed,
  so the default MSVC target failed at link (`link.exe` not found).
- Options considered:
  - Install VS Build Tools + MSVC — pro: Tauri's preferred Windows target; con: multi-GB install,
    slow, unnecessary for a platform-agnostic library.
  - Use Rust's GNU toolchain (`stable-x86_64-pc-windows-gnu`, bundles `rust-mingw` linker) — pro:
    lightweight, self-contained, builds/tests pure-Rust crates fine; con: for the eventual Windows
    Tauri *shell*, MSVC is still recommended (WebView2).
- Decision: Pin the GNU toolchain via `rust-toolchain.toml` for now; the core crate is
  platform-agnostic and its tests are valid under GNU. Revisit MSVC when scaffolding the Windows
  desktop shell.
- Rationale: Unblocks the core slice at $0 without a heavy VS install.
- Consequences: 11 integration tests pass (derive/recover/wrap/unwrap/pair round-trips). Crate
  emits `cdylib` too, ready for the later WASM build. `target/` git-ignored; `Cargo.lock` committed.
- Links: core/, rust-toolchain.toml, core/tests/keys.rs

## [EV-014] Switch Rust toolchain to MSVC (supersedes the GNU pin in EV-013)
- Date: 2026-07-05
- Status: accepted
- Context: Adding Automerge (slice 1) pulled `getrandom 0.4`, whose windows-gnu build needs a full
  MinGW binutils (dlltool + assembler) to generate a Windows import library. The bundled
  `rust-mingw` is minimal and lacks the assembler, so the GNU toolchain could not compile the
  dependency graph.
- Options considered:
  - Install full MinGW-w64 binutils (MSYS2) — lighter, keeps GNU; con: extra PATH plumbing, and
    Tauri's Windows shell prefers MSVC anyway.
  - Install VS Build Tools (MSVC + Windows SDK) — Rust's default Windows target and Tauri's
    recommended toolchain; con: multi-GB one-time install.
- Decision: Install VS Build Tools with the VCTools workload and pin
  `stable-x86_64-pc-windows-msvc` in `rust-toolchain.toml`.
- Rationale: MSVC is the strategic one-time cost — it's needed later for the Tauri Windows desktop
  shell and eliminates the MinGW binutils rabbit hole.
- Consequences: Full dependency graph (Automerge, ed25519, aes-gcm, argon2, bip39) compiles; all
  17 core tests pass under MSVC.
- Links: rust-toolchain.toml, EV-013

## [EV-015] Vault data model + Automerge CRDT store (v3 slice 1)
- Date: 2026-07-05
- Status: accepted
- Context: Need the Profile/Group/Item model in Rust and a per-profile CRDT document whose encrypted
  change-log is the unit of sync (EV-009/EV-011).
- Decision:
  - `model.rs`: `ProfileDoc { name, groups: Map<id,Group>, items: Map<id,Item>, updated_at }`
    reconcilable via autosurgeon. Collections are keyed maps (not vectors) so concurrent
    inserts/removes merge without positional collisions. `item_type` kept as a string for schema
    stability. Mirrors the v2 TS model 1:1 for migration.
  - `store.rs`: `ProfileStore` wraps an `automerge::AutoCommit`. Each mutation reconciles the
    hydrated struct back into the doc, extracts just the new changes (`get_changes(heads_before)`),
    and returns them AES-256-GCM-encrypted under the profile DEK (AAD = `envaulte:change:<id>`).
    `load` rebuilds from blobs (order-independent); `apply_encrypted_change` merges a peer's blob.
- Rationale: Keyed-map CRDT + encrypted-op-log gives conflict-free multi-device sync while the
  server only ever sees opaque ciphertext.
- Consequences: 6 store tests pass incl. reload-from-blobs, wrong-DEK rejection, profile-id AAD
  binding, cascade delete, and conflict-free concurrent merge. Uses `AutoCommit` (autosurgeon's
  `reconcile` requires it); the first `create` reconciles directly (empty doc can't be hydrated).
- Links: core/src/model.rs, core/src/store.rs, core/tests/store.rs, EV-009, EV-011

## [EV-016] WASM build + JS/TS adapter (v3 slice 2)
- Date: 2026-07-05
- Status: accepted
- Context: The React/PWA frontend must run on the same Rust core as the Tauri shells (EV-009), so the
  core is compiled to WebAssembly and exposed to JS.
- Decision:
  - `core-wasm/` crate: `wasm-bindgen` bindings exposing `generateRecoveryPhrase` and a `Vault`
    handle (fromPhrase, accountPublicKeyHex, create/openProfile, upsert/delete group/item,
    applyChange, snapshot). Blobs cross as base64 strings; domain objects as JSON.
  - Built with `wasm-pack` (bundler target for Vite, nodejs target for Node smoke tests).
  - wasm32 randomness wired up: `.cargo/config.toml` sets `getrandom_backend="wasm_js"`;
    core-wasm enables getrandom 0.2 `js`, getrandom 0.4 `wasm_js`, and uuid `js`.
  - `src/lib/core.ts`: typed TS adapter (`Core` class) — the single seam between UI and core.
  - Vite: `vite-plugin-wasm` + `vite-plugin-top-level-await`, build target `esnext`.
  - Generated `pkg`/`pkg-node` are git-ignored; regenerate with `npm run build:wasm`.
- Rationale: One Rust logic core, identical behavior across web + desktop + mobile.
- Consequences: Verified end-to-end — Node smoke (`smoke:core`) and in-browser via Vite dev
  (`smoke:core:web`, Playwright) both PASS, including cross-device conflict-free merge, under the
  strict CSP with no wasm errors. A dev-only self-check in `main.tsx` logs core health on boot.
  Fresh clones must run `npm run build:wasm` before `npm run dev|build`.
- Links: core-wasm/, src/lib/core.ts, vite.config.ts, .cargo/config.toml, scripts/smoke-wasm.cjs

## [EV-017] React UI rebuilt on the Rust core with profiles (v3 slice 3)
- Date: 2026-07-05
- Status: accepted
- Context: Replace the v2 React UI (which used TS crypto + a bank/credential model over IndexedDB)
  with one driven by the WASM core, and expose the Profile -> Group -> Item model.
- Decision:
  - Core/WASM extended for daily unlock: `wrap_roots_local`/`unwrap_roots_local` (keys.rs) store the
    root keys (RMK || account seed) wrapped by the master password; WASM exposes `Vault.fromLocal`
    and `wrapLocal`. Model JSON switched to serde camelCase to match UI types.
  - `src/lib/vaultStore.ts`: v3 Dexie DB `envaulte-v3` (settings, profiles, changes). Stores only
    ciphertext (the encrypted CRDT op-log) + non-secret metadata + the locally-wrapped root keys.
  - `src/hooks/useVault.ts`: session orchestration — create/unlock/recover/lock, profile
    add/switch/remove, group/item CRUD. Each mutation appends the returned encrypted blob to the
    op-log and re-snapshots.
  - UI: rewritten `AuthScreen` (create with confirm + strength meter, unlock, recover-by-phrase),
    `RecoveryPhraseDialog` (24-word one-time display), profile switcher, groups/items views reusing
    `GroupEditor`/`ItemEditor` (v2 `type` mapped to core `itemType` at the boundary). Auto-lock wired.
- Rationale: One Rust core now backs the web UI; profiles are first-class; local persistence is a
  pure encrypted op-log ready for sync (slice 4).
- Consequences: End-to-end verified (`npm run smoke:v3`, Playwright): create -> phrase -> add
  group+item -> lock -> unlock -> data persisted, no console errors. Build green; v2 vitest (13) and
  Rust core (19) still pass. v2 modules (repository/crypto/migrate) intentionally kept — the
  migration slice (6) needs them to read old vaults. Dev wasm bundle is 4.5 MB unoptimized; a
  release wasm-opt build will shrink it (future). `listProfiles` sorts in JS (createdAt not indexed).
- Links: core/src/keys.rs, core-wasm/src/lib.rs, src/lib/vaultStore.ts, src/hooks/useVault.ts,
  src/App.tsx, src/components/AuthScreen.tsx, scripts/smoke-v3.mjs

## [EV-018] Cloudflare zero-knowledge sync relay + client (v3 slice 4)
- Date: 2026-07-05
- Status: accepted
- Context: Make the same profiles appear on multiple devices via a $0 backend that never sees
  plaintext (EV-009/EV-010/EV-011).
- Decision:
  - `server/` Cloudflare Worker + D1. Auth = Ed25519 signed challenge (account IS the public key;
    no email/password): POST /v1/challenge -> nonce; POST /v1/auth (verify signature via Web Crypto
    Ed25519) -> bearer token. Stores per account: wrapped profile DEKs and opaque encrypted change
    blobs keyed by (pubkey, profileId, sha256(blob)); pull is cursor-based on an autoincrement seq.
    Schema bootstrapped in-code (CREATE TABLE IF NOT EXISTS); permissive CORS (server holds only
    ciphertext). Local dev via `wrangler dev` + local D1.
  - Core/WASM: `RootKeys::sign` + `Vault.signChallenge` for challenge signing.
  - `src/lib/sync.ts` SyncClient (authenticate/register/push/pull); `vaultStore` gains syncUrl +
    per-profile pull cursors; `useVault.syncNow` pushes all local blobs, pulls new ones, applies +
    persists them, and adopts profiles created on other devices (auto-selecting one on a fresh
    device). Sync UI = a button + server-URL dialog. CSP `connect-src` widened to allow the sync
    origin.
  - Fixed: recovery panel is now enabled on a fresh device (status "empty") so a new device can be
    onboarded from the phrase, not only reset an existing local vault.
- Rationale: Encrypted-op-log sync over a dumb relay keeps the server zero-knowledge while giving
  seamless multi-device.
- Consequences: Verified — Node protocol smoke (`smoke:sync`: push/pull/decrypt/auth, idempotency,
  forged+missing-token rejection) and full cross-device browser E2E (`smoke:sync:web`: A creates +
  syncs up, B recovers via phrase + syncs down + sees the item). 19 core tests + build green.
  Sync is manual ("Sync now") for now; background/auto-sync + QR pairing are future.
- Links: server/src/index.ts, server/wrangler.toml, src/lib/sync.ts, src/hooks/useVault.ts,
  scripts/smoke-sync.cjs, scripts/smoke-sync-web.mjs, index.html (CSP)

## [EV-019] Tauri 2 desktop shell (v3 slice 5)
- Date: 2026-07-05
- Status: accepted
- Context: Package the web app as a lightweight native desktop app (and prepare the same shell for
  mobile) per EV-009, without duplicating logic.
- Decision:
  - `src-tauri/` Tauri 2 project, detached from the root cargo workspace (empty `[workspace]`) so its
    heavy deps/profile don't affect `cargo test` for the core. `lib.rs` exposes `run()` with
    `#[cfg_attr(mobile, tauri::mobile_entry_point)]` so the identical shell targets iOS/Android next.
  - Hosts the SAME Vite web build (React + WASM core) — `beforeDevCommand`/`devUrl` for dev,
    `beforeBuildCommand: npm run build` + `frontendDist: ../dist` for release. `security.csp: null`
    defers to the app's own meta CSP. Icons generated via `tauri icon` from a source PNG (incl.
    iOS/Android sets).
  - npm scripts: `desktop:dev`, `desktop:build`.
- Rationale: Reuses 100% of the web UI + Rust core; native window at a fraction of Electron's size.
- Consequences: Verified — debug + release compile clean under MSVC; `tauri build --no-bundle`
  produced `envaulte-desktop.exe` (~4 MB) embedding the app, and it launches and stays running
  (WebView2 + WASM init OK). Installer bundling (MSI/NSIS) not exercised here (`--no-bundle`); it
  and the mobile targets are follow-ups. `src-tauri/target` git-ignored; icons committed as assets.
- Links: src-tauri/, src-tauri/tauri.conf.json, src-tauri/src/lib.rs, package.json

## [EV-020] Frontend polish: dark/light theme, "modes" catalog, monogram tiles
- Date: 2026-07-05
- Status: accepted
- Context: Owner asked for a minimalistic "local vault" look, smooth flows, and guided "modes"
  (finance with popular banks, site logins with popular sites, plus others we support).
- Decision:
  - Theme: `makeTheme(mode)` factory (deep-slate dark + calm light) with teal accent, Inter,
    rounded cards, hairline borders, blurred app bar, subtle gradient backdrop. `ThemeModeProvider`
    persists choice (localStorage), system-aware default biased to dark; toggle in the app bar.
  - Modes: data-only `src/lib/catalog.ts` — Finance (banks), Site logins (sites), Identity, Secure
    notes, Wi-Fi, Crypto wallet — each with an item type + template fields; banks/sites carry brand
    colors + presets. `ModePicker` (mode grid -> searchable preset grid -> Custom). Picking scaffolds
    a brand-colored group (reused by name) + opens the item editor pre-filled.
  - Branding: `Monogram` tile (colored initials) instead of external logos — deliberate privacy +
    no-network + no-copyright choice; used in the group list, group header, and preset grid.
  - "New" is now the primary add entry; manual group/item add kept as fallback.
- Rationale: Guided, on-brand entry for the most common vault contents without leaking which
  banks/sites a user has; minimal, themeable, offline.
- Consequences: Verified in-browser (`smoke:modes`, Playwright): theme toggle + Finance (HDFC) and
  Site logins (GitHub) scaffold branded groups + prefilled items, no console errors. Build green.
  Fixed: ModePicker resets to the mode grid on close. Mobile app NOT yet built (desktop only;
  Android is a follow-up slice, iOS needs macOS).
- Links: src/theme.ts, src/ThemeModeProvider.tsx, src/lib/catalog.ts, src/components/ModePicker.tsx,
  src/components/Monogram.tsx, src/App.tsx, scripts/smoke-modes.mjs

## [EV-021] Frontend polish pass: framer-motion + sonner + lucide + glass design system
- Date: 2026-07-06
- Status: accepted
- Context: Owner wanted a much more polished, modern app look using popular libraries. The v3 UI
  worked but was fairly stock Material: static (no motion), Material icons, a plain Snackbar, and
  "Inter" was named in the theme but never actually loaded (CSP blocks external fonts, no @fontsource).
- Options considered:
  - Rewrite on Tailwind + shadcn/ui — pro: trendiest look; con: full rewrite of every component,
    Tailwind/MUI coexistence churn, high risk/slow. Wrong for the time-box.
  - Elevate the existing MUI stack with polish libraries — pro: reuses all components + the 644-line
    shell, low risk, fast; con: ceiling is "great MUI app," not fully bespoke.
- Decision: Elevate MUI. Add framer-motion (entrance + stagger + spring micro-interactions), sonner
  (modern stacked toasts, replacing MUI Snackbar), lucide-react (icon set, replacing @mui/icons),
  and @fontsource-variable/inter (offline Inter, CSP-safe). Rebuild theme.ts as a glassy design
  system (layered radial gradients, backdrop-blur glass surfaces, colored glow shadows, gradient
  primary buttons, custom scrollbars). No CSP change needed (style-src already allows 'unsafe-inline').
- Rationale: Motion + a bundled real font + a glass system are the biggest perceived-polish levers
  at the lowest blast radius; keeps the app $0, offline, no-network.
- Consequences: MUI icons dependency stays installed but is superseded by lucide in touched files.
  Verified by build + desktop run. Editors (Group/Item) lightly restyled via theme, not rewritten.
- Links: src/theme.ts, src/lib/motion.ts, src/main.tsx, src/App.tsx, src/components/AuthScreen.tsx,
  src/components/ModePicker.tsx, src/components/Monogram.tsx

## [EV-022] Real brand logos, bundled offline (simple-icons) with monogram fallback
- Date: 2026-07-06
- Status: accepted (revisits EV-020)
- Context: Owner asked to show the "actual icons" (real brand logos) instead of monogram initials.
  EV-020 had deliberately used monograms to avoid leaking which banks/sites a user stores and to
  stay copyright-safe. The north-star (README) is local-first with ZERO network calls.
- Options considered:
  - Fetch favicons/logos at runtime (Google favicon, Clearbit) — pro: full coverage, no bundle
    cost; con: BREAKS the no-network guarantee and every request leaks which brands you store to a
    third party. Rejected — defeats the app's core privacy promise.
  - Bundle logos offline via simple-icons — pro: real recognizable logos, 100% offline/no-leak,
    tree-shaken so only used icons ship; con: some brands removed from simple-icons over trademark
    (coverage gaps), adds a little bundle size, trademarks remain owners'.
  - Keep monograms only — pro: zero change; con: doesn't meet the request.
- Decision: Bundle offline via simple-icons. `lib/brandIcons.ts` named-imports only the 23 covered
  brands (Vite tree-shakes the rest). `components/BrandTile.tsx` renders the real SVG logo on a
  brand-colored gradient tile when available, else delegates to `Monogram`. Wired into the group
  list, group header, and mode-picker preset grid.
- Rationale: Gets real logos WITHOUT compromising the zero-network / no-leak guarantee that is the
  whole point of the app. Monogram fallback keeps unknown/regional brands (SBI, Kotak, Citi, and
  the trademark-removed Microsoft/Amazon/LinkedIn/Slack) looking consistent.
- Consequences: +~26 kB to the main JS chunk (framer-motion + 23 icon paths); build green. simple-
  icons logos are CC0 but brand trademarks remain their owners' (nominative use in a personal
  vault is standard). Adding a brand = add one named import + one map entry.
- Links: src/lib/brandIcons.ts, src/components/BrandTile.tsx, src/App.tsx, src/components/ModePicker.tsx,
  src/lib/catalog.ts (comment)

## [EV-023] Productize v3: public release on desktop + Android with rolling updates
- Date: 2026-07-06
- Status: proposed (to be picked up later — recorded as the next-steps plan; not yet started)
- Context: Owner wants to use Envaulte as a real product: build an Android app, publish a public
  release, and ship rolling updates/fixes. This is a strategic direction spanning security, mobile,
  distribution, and CI. Recorded now so we can resume with a clear plan; see ROADMAP.md for the
  phased breakdown.
- Key facts that shape the plan:
  - The GitHub repo `starkaritra/Envaulte` is **already PUBLIC**, and the EV-007 leaked recovery
    key is **still in history** (initial commit `cf325b6`) — i.e. exposed right now. Purging +
    rotating is the #1 blocker (P0.1), urgent independent of the release.
  - No LICENSE exists yet (blocks legitimate public use).
  - Tauri 2 mobile entry point is already wired (`#[cfg_attr(mobile, tauri::mobile_entry_point)]`),
    so Android is feasible via `tauri android` without an architecture change.
  - The app reuses one Rust core + one web UI across web/desktop/mobile (EV-009/019), so Android
    inherits all logic; the main mobile risks are WebView WASM/Argon2id performance and a
    desktop-first UI needing a responsive pass.
- Options considered (distribution + updates):
  - Google Play only — pro: trusted, automatic updates; con: $25 account, review, privacy-policy
    requirement, slower iteration.
  - GitHub Releases (APK + Tauri desktop updater) + in-app update check — pro: fast rolling
    updates we fully control, $0; con: sideloading friction on Android, we build the updater flow.
  - PWA (Cloudflare Pages/GitHub Pages) — pro: instant updates, installable, $0; con: not a native
    store presence; still local-first.
  - Ship sync in v1 vs local-only first — local-only minimizes blast radius and ops burden.
- Decision (proposed, recommended path): phase the work security-first.
  - Phase 0 blockers: purge+rotate the leaked key, add a LICENSE, fix the final app identifier
    (one-way door for Play), publish a threat model/SECURITY.md.
  - Phase 1: Android via Tauri 2 mobile (toolchain → init → WebView/Argon2id validation → mobile
    responsive pass → signing → build).
  - Phase 2: keep v1 **local-only**; deploy the Cloudflare sync backend as a fast-follow.
  - Phase 3: rolling updates via Tauri updater (desktop) + Play/GitHub-Releases (Android), optional
    PWA channel; semver, tag-driven.
  - Phase 4: GitHub Actions release automation (build+sign+publish on tag).
  - Phase 5: product polish (onboarding, a11y, privacy policy, support).
- Rationale: front-loads the exposed-secret and one-way-door risks; reuses the existing single-core
  architecture so Android is mostly toolchain + UX, not a rewrite; separates the risky sync ops from
  the v1 launch.
- Consequences / open decisions (resolve on pickup): license choice; final app identifier; sync in
  v1 or not; distribution channels; per-platform update mechanism; Argon2id params on mobile. None
  are started yet — this ADR only records the plan.
- Links: ROADMAP.md (phased plan), EV-007 (leaked key), EV-009/018/019 (architecture, sync, desktop),
  EV-002 (per-packet KDF params — enables a lighter mobile Argon2 profile)

## [EV-024] Executed P0.1 — purged leaked secret from git history + full remote reset
- Date: 2026-07-07
- Status: accepted (completes the remediation flagged in EV-007; realizes EV-023 Phase 0 P0.1)
- Context: EV-007 flagged that the leaked v2 recovery key (value intentionally not reproduced here;
  see EV-007) and tracked build artifacts remained in git history on the already-public repo.
  EV-023 P0.1 made purging + rotating the #1 release blocker. This ADR records the executed
  remediation.
- What the leak actually was (assessed, not assumed): the string matches v2's
  `generateRecoveryKey()` format (`src/lib/crypto.ts`, v2) — a real recovery key that wraps the
  vault key and can reset the master password. BUT a recovery key alone cannot decrypt anything:
  it needs the encrypted vault data, which lived only in the browser's local IndexedDB and was
  NEVER committed (not in `dist/`, not synced). Practical exposure = low; still invalidated on
  principle.
- Actions taken (local history rewrite):
  - Full mirror + all-branch bundle backups taken first (one-way-door safety).
  - `git filter-repo --invert-paths` purged `.env`, `dist/`, and `tsconfig.app.tsbuildinfo` from
    ALL history on every branch (master, v1, v2, v3).
  - Verified: the leaked string is gone from every blob; only those target files were removed
    (diff vs pre-rewrite backup); all branch trees otherwise byte-identical.
- Options considered (getting the clean history onto the remote):
  - Force-push the rewritten history — pro: keeps stars/issues/history; con: GitHub Desktop has
    NO force-push button (2024+), CLI needs `starkaritra` creds that live only in Desktop, and
    force-push still leaves old commits reachable by SHA until GitHub Support purges them.
  - Delete the remote repo + recreate empty + normal push — pro: a COMPLETE server-side purge
    (nothing reachable by SHA), and a normal push works from Desktop with no force-push button and
    no extra sign-in; con: loses stars/issues/watchers (≈none on a personal pre-release repo),
    detaches any forks, resets repo metadata.
  - Add a new commit that deletes the file — REJECTED: does not remove the secret from history.
- Decision: delete `starkaritra/Envaulte` on GitHub, recreate it empty, and publish the clean
  local history from GitHub Desktop (normal push, no divergence). Chosen because it fully purges
  the secret server-side AND fits the only working auth path (Desktop's saved login).
- Rationale: treats the exposed secret as compromised, removes it as completely as GitHub allows,
  and does so via a path that actually works given the credential constraints.
- Consequences:
  - Remote history is reset; anyone who cloned must re-clone. Old commit SHAs are dead.
  - Rotation still owed: confirm no live vault trusts the leaked v2 key (v3 uses 24-word BIP39
    phrases — a different scheme, so v3 vaults are unaffected). Tracked as follow-up.
  - Backups retained off-repo: session mirror `Envaulte-backup-pre-p01.git` +
    `Envaulte-clean-all-branches.bundle`.
- Links: EV-007, EV-023 (P0.1), src/lib/crypto.ts (v2 generateRecoveryKey), ROADMAP.md

## [EV-025] License: Apache-2.0 (P0.2)
- Date: 2026-07-07
- Status: accepted (realizes EV-023 Phase 0 P0.2)
- Context: The repo had no license, which legally means "all rights reserved" and blocks any
  legitimate public use — a release blocker. A license had to be chosen before going public.
- Options considered:
  - MIT — pro: simplest, maximum adoption; con: NO patent grant, allows closed-source
    commercialization of the work with no obligation.
  - Apache-2.0 — pro: permissive (high adoption, orgs trust it) AND an explicit patent grant
    (defensive, fits the project's patent/paper angle); con: slightly longer, still permits
    closed forks.
  - AGPL-3.0 — pro: strong copyleft, forces hosted forks to stay open (good "open security tool"
    story); con: many organizations ban AGPL (caps adoption), and as a local-first app the network
    clause rarely bites.
- Decision: Apache-2.0. Added `LICENSE` (verbatim text, copyright "2026 Aritra Das"), a `NOTICE`
  file (Apache convention; also carries the Simple Icons / brand-trademark nominative-use note,
  addressing P0.5), `"license": "Apache-2.0"` in package.json, and a License section in the README.
- Rationale: Best balance of adoption + portfolio credibility + the patent grant that matches the
  owner's stated goals; permissive licensing maximizes reach for a public product.
- Consequences: Contributions are inbound under Apache-2.0 (§5). Downstream users must preserve the
  NOTICE. Partially covers P0.5 (brand-logo trademark note now lives in NOTICE). Does not by itself
  resolve P0.3 (app identifier) or P0.4 (threat model / SECURITY.md).
- Links: LICENSE, NOTICE, package.json, README.md (License section), EV-022 (brand logos), EV-023 (P0.2/P0.5)

## [EV-026] Final app identifier: io.github.starkaritra.envaulte (P0.3)
- Date: 2026-07-07
- Status: accepted (realizes EV-023 Phase 0 P0.3)
- Context: The Tauri identifier was the placeholder `dev.envaulte.app`. Tauri uses it as the desktop
  bundle ID and derives the Android `applicationId` from it. The Play `applicationId` is a ONE-WAY
  DOOR — it can never change after the first store publish — so it had to be locked before Android
  work / release.
- Options considered:
  - `io.github.starkaritra.envaulte` — pro: $0, a namespace the owner PROVABLY controls (their
    GitHub account), collision-free, works forever, and is the F-Droid-recommended pattern when you
    don't own a domain; con: less "branded" than a custom domain (but the identifier is invisible to
    end users).
  - `app.envaulte.dev` / keeping `dev.envaulte.app` — pro: clean branding; con: only legitimate if
    the owner actually holds the `.dev`/`.app` domain, which they don't — risky for a permanent ID.
  - `com.aritradas.envaulte` — pro: ties app to owner; con: requires owning that personal domain.
- Decision: `io.github.starkaritra.envaulte`. Set in `src-tauri/tauri.conf.json` (the single source
  of truth; no Android project generated yet, so nothing else to update).
- Rationale: safest choice for a one-way door — a controlled, collision-free, $0 namespace. The
  marketing name stays "Envaulte" and a custom domain can still be added later without touching the
  identifier.
- Consequences: this ID is now permanent for any Play release. Desktop bundle ID also uses it.
  When Android is initialized (Phase 1), `tauri android init` will derive the applicationId from it.
- Links: src-tauri/tauri.conf.json, ROADMAP.md (P0.3, Phase 1), EV-023

## [EV-027] Threat model + SECURITY.md (P0.4)
- Date: 2026-07-07
- Status: accepted (realizes EV-023 Phase 0 P0.4)
- Context: It's a vault; before a public release we must publish the security model, known
  limitations, intended-use boundaries, and a responsible-disclosure process (P0.4).
- Decision: added `SECURITY.md` at the repo root, documenting the ACTUAL v3 architecture (BIP39
  recovery phrase → HKDF → Ed25519 account key + RMK → per-profile DEK → AES-256-GCM CRDT blobs;
  Argon2id 64 MiB/t3/p1 local unlock; QR pairing under a PIN; zero-knowledge Cloudflare/D1 relay
  authenticated by Ed25519-signed challenge). Includes an honest "protects against / does NOT
  protect against" threat model, a crypto summary table, intended-use boundaries, and an explicit
  "not third-party audited" statement.
- Disclosure channel: **GitHub private vulnerability reporting only** (owner's choice — no personal
  email exposed; maintainer enables it under Settings → Code security). No paid bounty (independent
  project).
- Rationale: matches the responsible-AI/security bar (state limitations + intended use, no
  over-claiming) and gives researchers a private path to report.
- Consequences / follow-ups:
  - **`architecture.md` is STALE** — it still describes the v2 design (crypto.ts, recovery *key*,
    IndexedDB) rather than the v3 Rust core. SECURITY.md links to it, so it should be refreshed to
    v3 as a docs-hygiene follow-up (not a release blocker, tracked separately).
  - Maintainer must toggle on GitHub private vulnerability reporting for the link to work.
- Links: SECURITY.md, core/src/{keys.rs,crypto.rs,store.rs}, server/src/index.ts, index.html (CSP),
  architecture.md (stale — needs v3 refresh), EV-009 (v3 pivot), EV-023 (P0.4)

## [EV-028] Distribution + rolling-updates strategy: $0 native (GitHub Releases) (Phase 1/3/4)
- Date: 2026-07-07
- Status: accepted (kicks off EV-023 Phase 1/3/4 — productization)
- Context: Owner wants installable native apps on desktop + Android with rolling (automatic)
  updates, at $0. Needed to choose per-platform distribution + update mechanisms before building.
- Options considered (Android):
  - Google Play — pro: trusted, frictionless install, automatic updates; con: one-time $25
    developer fee, review process, mandatory privacy policy.
  - GitHub Releases APK + in-app update check — pro: $0, no review, full control; con: sideload
    friction ("install from unknown sources"), we build the update-check ourselves.
  - F-Droid — pro: $0, automatic updates via the F-Droid client; con: needs reproducible builds,
    slower to list.
- Decision: **$0 native route.** Desktop = Tauri installers on GitHub Releases + `tauri-plugin-updater`
  for signed silent auto-update. Android = Tauri APK on GitHub Releases + an in-app "update available"
  check (compare installed version to a GitHub-hosted manifest, prompt to download). CI/CD = GitHub
  Actions building/signing/publishing on each `v*` tag. Play deferred (can add later; app identifier
  already locked in EV-026).
- Signing keys (ONE-WAY DOOR): generated a Tauri updater keypair (minisign). The **private key +
  password** are stored OUTSIDE the repo (session files) and must live only in GitHub Secrets
  (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`); the **public key** is embedded
  in `tauri.conf.json`. If the private key/password is lost, existing installs cannot verify future
  updates — safeguard it. An Android release keystore will be generated similarly when Android is built.
- Rationale: gets installable apps + rolling updates at $0, verifiable incrementally (desktop is
  buildable on the current Windows box; Android/macOS go through CI). Play's only real edge (trust,
  frictionless install) can be added later without rework.
- Consequences: users sideload the Android APK (accept "unknown sources"); we own the update-check
  UX; signing keys become critical secrets; CI must hold them. Versioning is semver, tag-driven.
- Links: tauri.conf.json (updater pubkey), .github/workflows (CI, pending), EV-023 (Phase 1/3/4),
  EV-026 (app identifier)

## [EV-029] Android build validated on a real device (Phase 1)
- Date: 2026-07-07
- Status: accepted (realizes EV-023 Phase 1.1–1.3)
- Context: Needed to prove the single-Rust-core + web-UI app actually builds and runs as a native
  Android app, and that the memory-hard Argon2id WASM survives Android WebView (the #1 mobile risk).
- What was done: installed the Android toolchain locally (OpenJDK 17, SDK cmdline-tools, platform
  android-34, build-tools, NDK 26.1.10909125, cmake) + Rust android targets; `tauri android init`;
  built a debug arm64 APK; installed on a real device (Android 16) over adb; created and unlocked a
  vault successfully.
- Fixes required along the way:
  - Split capabilities so `updater:default` is desktop-only (`desktop-updater.json` with
    `platforms: [windows,macOS,linux]`); the updater plugin isn't compiled on Android, so an
    all-platforms capability broke the mobile build.
  - Windows **Developer Mode** must be ON — Tauri creates a symlink for the `.so` into the APK's
    jniLibs, which Windows blocks otherwise.
- Result / findings: **Argon2id (64 MiB) + Rust-core WASM run fine on the device** — no KDF
  down-tuning needed (risk retired). **The desktop-first UI needs a mobile responsiveness + app-like
  overhaul** (Phase 1.5) — now the active work.
- Consequences: Android is a real target with no architecture change. `gen/android` is generated
  (gitignored) and reproducible via the recipe in ROADMAP. Still to do: persistent-storage request,
  release keystore/signing, in-app APK update check, CI Android job, and the mobile UX pass.
- Links: ROADMAP.md (Phase 1 + build recipe), src-tauri/capabilities/*, EV-023, EV-028 (updater)

## [EV-030] Cross-device sync model: QR pairing (keys) + deployed zero-knowledge relay (data)
- Date: 2026-07-07
- Status: accepted (activates EV-023 Phase 2 sync; resolves the "sync in v1?" open decision toward deploy)
- Context: A profile created on one device must appear on another. Needed to pick how a second
  device (a) joins the account and (b) receives the encrypted data.
- Current state (before this ADR):
  - Relay sync is BUILT + wired (`SyncClient`, `useVault.syncNow`, Cloudflare Worker): devices
    sharing an account push/pull encrypted CRDT blobs; server sees only ciphertext. But the relay
    is local-dev only (placeholder D1 id), not deployed.
  - The ONLY wired way for device 2 to join the account is the recover flow = typing all 24 words
    (clunky; needlessly exposes the cold-backup phrase).
  - QR pairing EXISTS in the Rust core (`make_pairing_bundle`/`open_pairing_bundle` in keys.rs:
    {RMK, account_seed} AEAD-encrypted under a short PIN; the recovery phrase is NEVER included) but
    is NOT exposed to WASM or the UI.
- Key nuance: QR pairing transfers KEYS/identity, not the vault DATA. After pairing, the encrypted
  data still needs a transport between devices.
- Options considered (data transport):
  - Deploy the Cloudflare relay — pro: true "scan once, stays in sync" ongoing sync, still
    zero-knowledge; con: must deploy a Worker + D1 (needs a Cloudflare account; free tier), ops.
  - Serverless one-time transfer (bundle a data snapshot in the QR/file/LAN) — pro: no server;
    con: one-time copy only, no live sync, bigger payload.
- Decision: **QR pairing for onboarding + deploy the Cloudflare zero-knowledge relay for ongoing
  data sync.** Wire `make_pairing_bundle`/`open_pairing_bundle` into WASM + UI (device 1 shows a
  PIN-encrypted QR; device 2 scans + enters the PIN → gets the account keys without typing 24 words),
  then the relay flows the encrypted data automatically.
- Rationale: best UX ("scan and it stays in sync"), keeps the cold-backup phrase offline for routine
  device-adding, and reuses the already-built zero-knowledge relay.
- Consequences / work items: (1) expose pairing in WASM + core.ts + useVault; (2) QR generate/scan
  UI + Android camera permission + offline QR libs; (3) deploy the Worker (`wrangler d1 create` →
  real database_id → deploy) and set the public relay URL as the app default; (4) harden the relay
  for production (rate limiting, retention). Server remains zero-knowledge (ciphertext only).
- Links: core/src/keys.rs (pairing), core-wasm/src/lib.rs, src/lib/sync.ts, src/hooks/useVault.ts,
  server/ (Worker + wrangler.toml), EV-009/EV-018 (sync architecture), ROADMAP Phase 2

## [EV-031] Sharing boundary is the ACCOUNT, not the profile (sync model clarification)
- Date: 2026-07-08
- Status: accepted (documents current behavior; not a code change)
- Context: A natural question — "profile 1 syncs devices A+B, profile 2 syncs devices A+C; what
  happens?" — revealed that the sharing model isn't per-profile. Recording it so the boundary is
  explicit and future sharing features are designed against reality.
- How sync actually works (from the code):
  - A **device is linked to exactly one account** — the identity derived from the 24-word recovery
    phrase (Ed25519 account key + Root Master Key). Pairing shares the whole account's keys, and
    `pairDevice` calls `destroyAll()` first, so a device holds ONE account at a time
    (`src/hooks/useVault.ts`, one `config` + one `local` wrapped-roots row).
  - **Profiles live inside an account** — each profile is a CRDT doc whose DEK is wrapped by the
    account's single RMK. They are organizational containers, not separate identities.
  - **Sync copies EVERY profile of the account to EVERY device on it.** The server stores data
    keyed by the account public key (`profiles`/`changes` tables PRIMARY KEY on `pubkey`), and
    `syncNow` auto-**adopts** any profile found under the account that a device lacks
    (the "adopt profiles created on other devices" loop).
- Consequence for the A/B/C scenario: if A, B, C all pair to the same account, then B and C each
  pull BOTH profile 1 and profile 2. You CANNOT scope profile 2 to only A+C while keeping it off B —
  profiles have no per-device list; the account does, all-or-nothing. And a single device cannot
  hold two different accounts at once (pairing wipes the previous).
- What selective per-profile / per-device sharing WOULD require (not built): per-profile identities
  or keys plus a server-side ACL (share grants), instead of one account key wrapping every profile.
  Tracked as the long-term "Family/team vault sharing with explicit permission boundaries" (ROADMAP).
- Rationale for the current design: one account = one recovery phrase = one key hierarchy is the
  simplest zero-knowledge model and keeps the cold backup singular; multi-device is pairing, and all
  profiles ride along. Selective sharing is a deliberate future feature, not an accident.
- Links: src/hooks/useVault.ts (openAllProfiles, pairDevice, syncNow), core/src/keys.rs (RMK wraps
  all DEKs), server/src/index.ts (pubkey-keyed tables), ROADMAP.md (long-term sharing), EV-030

## [EV-032] Shipped v0.3.1 — first production release (realizes EV-023/EV-028)
- Date: 2026-07-08
- Status: accepted
- Context: First public-product release across desktop + Android with rolling updates, via the $0
  GitHub Releases route (EV-028). Executed the full pipeline end-to-end.
- What shipped: `v0.3.1` on GitHub Releases, built + signed entirely by CI
  (`.github/workflows/release.yml`): Windows/macOS/Linux installers + `latest.json` (desktop
  auto-update via tauri-plugin-updater), and a signed Android APK (in-app update check for sideload).
- Setup done for it: 7 GitHub Actions secrets — `TAURI_SIGNING_PRIVATE_KEY`(+`_PASSWORD`),
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`,
  `VITE_SYNC_URL`. Android release keystore + updater minisign key generated and kept OUT of the repo
  (session files / secrets only) — must be backed up offline (one-way door for future updates).
- Issue hit + fix: the first tag (`v0.3.0`) failed the Linux/macOS legs because
  `rust-toolchain.toml` pinned `channel = "stable-x86_64-pc-windows-msvc"` (a Windows-only tuple that
  wasm-pack's `cargo metadata` rejects cross-platform). Changed to plain `stable`; re-cut as `v0.3.1`
  (Windows had already built on v0.3.0; the bump rebuilt all platforms + Android cleanly).
- Consequences / follow-ups: repo is still PRIVATE, so GitHub private vulnerability reporting is
  deferred until it goes public (the feature is free only on public repos). Optional next: make sync
  automatic; delete the empty `v0.3.0` release; PWA channel; Google Play. Signing keys must be
  safeguarded offline.
- Links: .github/workflows/release.yml, rust-toolchain.toml, EV-023 (productize), EV-028 (distribution),
  EV-026 (identifier), EV-025 (license)
