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
- Links: .gitignore, commit "chore(security): untrack leaked .env..."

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
