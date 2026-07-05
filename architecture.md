# Envaulte — Architecture

Envaulte is a **local-first, heavily-encrypted personal vault** for passwords, PINs, cards, bank
details, secure notes, and identity documents. Everything stays in your browser; nothing is sent
to a server. This document is the normative description of how the pieces fit together.

## The core idea in one paragraph

You choose a **master password**. Envaulte generates a random 256-bit **vault key** and uses it to
encrypt every record. The vault key itself is never stored in the clear — it is "wrapped"
(encrypted) by a key derived from your master password with **Argon2id** (a deliberately slow,
memory-hungry function that makes password-guessing expensive). A separate one-time **recovery
key** wraps a second copy of the vault key, so you can reset a forgotten master password without
losing data. All encrypted blobs live in the browser's **IndexedDB** database.

## Layers

```mermaid
flowchart TD
  UI["React UI (App.tsx, components/)"] --> REPO["repository.ts (vault lifecycle + CRUD)"]
  UI --> HOOKS["hooks/useAutoLock, lib/security (clipboard, strength)"]
  REPO --> CRYPTO["crypto.ts (Argon2id + AES-GCM)"]
  REPO --> MIGRATE["migrate.ts (v1 -> v2 records)"]
  REPO --> DB["db.ts (Dexie / IndexedDB)"]
  BACKUP["backup.ts (encrypted export/import)"] --> CRYPTO
  UI --> BACKUP
  CRYPTO --> TYPES["types.ts (versioned schema)"]
  DB --> IDB[("IndexedDB: bank-vault-db")]
```

## Components

| File | Responsibility |
| --- | --- |
| `src/App.tsx` | Dashboard orchestration, session state, group/item CRUD wiring, auto-lock. |
| `src/components/AuthScreen.tsx` | Create / unlock / recover UI + password strength meter. |
| `src/components/GroupEditor.tsx` | Add/edit a group (container). |
| `src/components/ItemEditor.tsx` | Add/edit a typed item with dynamic secret/plain fields. |
| `src/components/BackupDialog.tsx` | Encrypted export/import UI. |
| `src/components/RecoveryDialog.tsx` | One-time recovery-key handoff. |
| `src/hooks/useAutoLock.ts` | Inactivity timer that clears the vault key. |
| `src/lib/repository.ts` | Vault lifecycle, encrypted CRUD, upgrade-on-unlock migration. |
| `src/lib/crypto.ts` | Argon2id key derivation, AES-GCM encrypt/decrypt, AAD binding. |
| `src/lib/migrate.ts` | Lossless legacy `Bank`/`Credential` → `VaultGroup`/`VaultItem`. |
| `src/lib/backup.ts` | Passphrase-encrypted backup file format. |
| `src/lib/security.ts` | Password-strength estimate, clipboard auto-clear. |
| `src/lib/itemTypes.ts` | Item-type labels + default field templates. |
| `src/lib/db.ts` | Dexie schema (physical tables `banks`/`credentials` kept for data safety). |
| `src/types.ts` | Versioned domain + persistence + crypto types. |

## Security model

- **Key hierarchy:** master password → (Argon2id) → wrap key → decrypts → vault key → (AES-GCM)
  → decrypts → each record. A recovery key wraps a second copy of the vault key.
- **KDF:** Argon2id, 64 MiB / t=3 / p=1, parameters stored per-packet so they can be raised later
  without breaking existing vaults. Legacy PBKDF2 packets are still readable and are re-wrapped to
  Argon2id automatically on the next unlock.
- **Record encryption:** AES-256-GCM. Each record authenticates an **AAD** of `group:<id>` or
  `item:<id>`, so ciphertext cannot be swapped or relocated in the DB undetected.
- **Session:** the master password is discarded after unlock; only the vault key is held in memory,
  and it is cleared on lock, logout, or 5 minutes of inactivity.
- **Transport/XSS:** strict Content-Security-Policy; no network calls (`connect-src 'self'`).
- **Backups:** exported files are encrypted under a separate user passphrase; plaintext is never
  written to disk.

## Backward compatibility (no data loss)

Vaults created by v1 open unchanged. On unlock, the repository layer (a) re-wraps the master key
with Argon2id if needed, (b) converts any legacy `Bank`/`Credential` records to the generalized
`VaultGroup`/`VaultItem` shape and re-saves them with AAD, and (c) bumps `config.version` 2→3. The
IndexedDB database name (`bank-vault-db`) and physical table names are intentionally preserved.

## Known limitations

- Still a browser app, not a hardened native password manager; data is tied to the browser profile.
- Clearing browser storage removes the vault.
- Losing both the master password and the recovery key means the vault cannot be recovered.
- The leaked recovery key from the initial commit remains in git history until history is rewritten.
