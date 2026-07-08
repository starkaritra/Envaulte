# Envaulte — Architecture (v3)

Envaulte is a **local-first, heavily-encrypted personal vault** for passwords, PINs, cards, bank
details, secure notes, and identity documents. Your secrets are encrypted **on your device**; only
ciphertext ever leaves it, and only if you turn on sync. This document is the normative description
of how the pieces fit together in the current **v3** architecture.

> A note on terms: a few unavoidable technical words appear below (Argon2id, CRDT, HKDF, …). Each is
> explained in plain language the first time it appears. Nothing here is magic — it's all in the code
> paths cited.

## The one-paragraph mental model

You pick a **master password**. From a randomly generated **24-word recovery phrase** (a BIP39
mnemonic — the same kind hardware crypto wallets use), Envaulte derives two long-lived keys: an
**account identity key** (used only to prove who you are to the optional sync server) and a **Root
Master Key (RMK)** that never leaves the device. The RMK wraps (encrypts) a per-**profile** data key
(DEK), and that DEK encrypts your actual records. For everyday use you don't retype the phrase — the
keys are stored on the device wrapped under your master password via **Argon2id** (a deliberately
slow, memory-hungry function that makes password-guessing expensive). Adding a second device is a
one-time **QR pairing** (keys travel encrypted under a short PIN); after that, edits flow between
devices through a **zero-knowledge relay** that only ever sees ciphertext.

## The big picture

```mermaid
flowchart TD
  subgraph UI["React + TypeScript UI (src/)"]
    APP["App.tsx — dashboard, mobile nav"]
    AUTH["AuthScreen / Pair dialogs"]
    HOOKS["hooks/useVault, useAutoLock"]
    ADAPTER["lib/core.ts — typed WASM adapter"]
    STORE["lib/vaultStore.ts — Dexie/IndexedDB"]
    SYNCC["lib/sync.ts — relay client"]
    UPD["lib/updater.ts — desktop+Android updates"]
  end
  subgraph CORE["Rust core (core/) compiled to WASM (core-wasm/)"]
    KEYS["keys.rs — BIP39 to account+RMK, DEK wrap, pairing"]
    CRYPTO["crypto.rs — AES-256-GCM, Argon2id, OsRng"]
    STORER["store.rs — Automerge CRDT, encrypted change blobs"]
    MODEL["model.rs — Group / Item / ProfileDoc"]
  end
  subgraph SHELL["Tauri shell (src-tauri/)"]
    DESK["desktop — updater plugin"]
    ANDROID["android — gen/android, CAMERA"]
    OPENER["opener + process plugins"]
  end
  RELAY["server/ — Cloudflare Worker + D1 (zero-knowledge relay)"]

  APP --> HOOKS --> ADAPTER --> CORE
  APP --> AUTH
  HOOKS --> STORE
  HOOKS --> SYNCC --> RELAY
  APP --> UPD
  ADAPTER -->|wasm-bindgen| KEYS
  KEYS --> CRYPTO
  STORER --> CRYPTO
  UI -.packaged by.-> SHELL
```

## Components

| Path | Responsibility |
| --- | --- |
| `core/src/keys.rs` | Key hierarchy: BIP39 phrase to HKDF-SHA256 to account Ed25519 key + Root Master Key; wrap/unwrap per-profile DEKs (AES-GCM, AAD-bound to the profile id); wrap the roots locally under the master password; QR **pairing** bundle (PIN-encrypted account keys, phrase never included). |
| `core/src/crypto.rs` | The only place ciphers are touched: AES-256-GCM AEAD and Argon2id (64 MiB / t=3 / p=1). Randomness from the OS CSPRNG (`OsRng`). |
| `core/src/store.rs` | Per-profile **CRDT** (Automerge) document. A CRDT — Conflict-free Replicated Data Type — lets two devices edit offline and merge without conflicts. Every mutation emits an encrypted **change blob**. |
| `core/src/model.rs` | Domain types: `Group`, typed `Item` (with `Field`s), `ProfileDoc` (`{name, groups, items}`). |
| `core/src/error.rs` | `CoreError` variants surfaced across the WASM boundary. |
| `core-wasm/src/lib.rs` | `wasm-bindgen` bindings exposing a `Vault` handle to JS: `fromPhrase`/`fromLocal`/`fromPairing`, `wrapLocal`, `makePairingBundle`, `signChallenge`, `accountPublicKeyHex`, `createProfile`/`openProfile`, `upsert/delete` group/item, `applyChange`, `snapshot`. |
| `src/lib/core.ts` | The single typed seam between React and the Rust core (the UI never touches crypto/CRDT directly). |
| `src/lib/vaultStore.ts` | Local persistence via **Dexie/IndexedDB**: `settings` (config, master-wrapped roots, sync URL + cursors), `profiles` (id, name, wrapped DEK), `changes` (per-profile encrypted blobs). Holds `DEFAULT_SYNC_URL` (from `VITE_SYNC_URL`). |
| `src/lib/sync.ts` | `SyncClient`: authenticate by signing a server challenge, then push/pull opaque encrypted change blobs and wrapped DEKs. |
| `src/hooks/useVault.ts` | Orchestrates create / unlock / recover / **pairDevice** / lock, profile + item CRUD, and `syncNow` (push+pull+adopt across all profiles). |
| `src/hooks/useAutoLock.ts` | Inactivity timer that drops the in-memory keys. |
| `src/lib/updater.ts` | Desktop: silent signed auto-update (tauri-plugin-updater). Android: in-app check vs the latest GitHub Release then open the APK to sideload. |
| `src/components/*` | `AuthScreen` (collapsible recovery), `PairDeviceDialog` (show QR + PIN), `PairScanDialog` (live camera scan + PIN), `ItemEditor`, `GroupEditor`, `ModePicker`, `BrandTile`/`Monogram`, `RecoveryPhraseDialog`. |
| `src/theme.ts` | MUI glass design system; mobile safe-area + full-screen dialog rules. |
| `server/src/index.ts` (+ `server/worker.js`) | The **zero-knowledge relay** (Cloudflare Worker + D1). `index.ts` is the canonical TS source; `worker.js` is the plain-JS build for the dashboard editor. |
| `src-tauri/` | The Tauri desktop + Android shell. `src/lib.rs` registers the process/opener plugins (+ updater on desktop). `gen/android/` is the tracked native project (holds the CAMERA permission + release signing config). |

## The key hierarchy (envelope encryption)

"Envelope encryption" = keys wrap other keys, like nested sealed envelopes; you only need the
outermost secret to open the chain.

```
24-word recovery phrase (cold root, 256 bits of entropy)
   |  BIP39 seed -> HKDF-SHA256 (splits one seed into independent keys)
   |--> Account Ed25519 keypair      -> proves account ownership to the sync relay
   +--> Root Master Key (RMK)        -> never leaves the device
            |  AES-256-GCM (wrap), AAD = "envaulte:dek:<profile-id>"
            +--> per-profile Data Encryption Key (DEK)
                     |  AES-256-GCM (encrypt), AAD = "envaulte:change:<profile-id>"
                     +--> encrypted CRDT change blobs = your records

Daily unlock:  master password --Argon2id(64 MiB, t=3, p=1)--> wrapping key
                                                               +- unwraps {RMK, account seed}
Device pairing (QR): {RMK, account seed} --AEAD under a short PIN--> QR bundle -> new device
                     (the recovery phrase is NEVER included in the QR)
```

- **AAD binding.** Every encrypted blob authenticates an "Additional Authenticated Data" label tying
  it to its purpose + identity, so ciphertext can't be silently swapped, relocated, or replayed into
  another profile.
- **Changing the master password** only re-wraps the local copy of the roots; data and its keys are
  untouched (instant, lossless).

## Core flows

1. **Create vault** (`useVault.createVault`): generate a 24-word phrase, derive roots, wrap the roots
   under the master password (Argon2id) into IndexedDB, save `config` (account public key), create a
   default profile (DEK wrapped by RMK) + its first CRDT change blob, show the phrase once.
2. **Unlock** (`useVault.unlock`): master password, Argon2id, unwrap roots, open every stored profile
   (skipping any that belong to a different account).
3. **Edit**: a UI action calls `core.upsert/delete…` which mutates the CRDT and returns an encrypted
   change blob, appended to `changes` in IndexedDB; the snapshot re-renders.
4. **Sync** (`useVault.syncNow` + `SyncClient`): sign a fresh server challenge; for each profile, push
   local blobs and pull remote ones and merge (CRDT, order-independent); **adopt** any profile the
   account has on the server but not locally. The server only ever stores ciphertext keyed by the
   account public key.
5. **Pair a device**: device 1 `makePairingBundle(pin)` renders a QR; device 2 scans/pastes it + PIN
   via `fromPairing`, joining the same account, and sets a new local master password. Data arrives on
   the next sync.
6. **Update**: desktop reads a signed `latest.json` and installs silently; Android compares versions
   against the latest GitHub Release and opens the APK to sideload.

## Security model (summary)

- **Ciphers:** AES-256-GCM (data + key wrapping), Argon2id (password stretching), Ed25519 (sync auth
  only), HKDF-SHA256 (key separation); all randomness from `OsRng`.
- **Session:** the master password is dropped after unlock; only keys live in memory, zeroized on
  lock/logout and after 5 minutes of inactivity. Clipboard auto-clears after a copy.
- **Transport / XSS:** strict Content-Security-Policy (`connect-src` limited to the relay origin +
  `api.github.com`); `wasm-unsafe-eval` is the single grant needed for the WASM KDF.
- **Sync relay:** account = Ed25519 public key (no email/password); auth by signing a one-time
  challenge; stores only ciphertext; per-IP rate limiting; permissive CORS is safe because every
  payload is already encrypted and every request is authenticated.
- **Sharing boundary = the account, not the profile** (EV-031): all of an account's profiles sync to
  all of its paired devices; there is no per-profile/per-device scoping yet.
- The full threat model (what it does and does **not** protect against, intended-use boundaries,
  "not third-party audited") lives in [`SECURITY.md`](./SECURITY.md).

## Platforms & packaging

One Rust core + one web UI drive every target:
- **Web/PWA:** the WASM build runs the exact same core in the browser.
- **Desktop (Tauri):** Windows/macOS/Linux installers; signed silent auto-update.
- **Android (Tauri):** `gen/android` native project; sideloaded signed APK + in-app update check.

CI (`.github/workflows/release.yml`) builds, signs, and publishes desktop installers + the Android
APK to a GitHub Release on each `v*` tag. See [`ROADMAP.md`](./ROADMAP.md) for the release plan and
[`decisions.md`](./decisions.md) (anchors `EV-NNN`) for the rationale behind each choice.
