# Envaulte

A local-first, heavily-encrypted personal vault for your most sensitive data — passwords, PINs,
payment cards, bank account details, secure notes, and identity documents. Everything is stored
**only in your browser** (IndexedDB) and encrypted client-side. No servers, no accounts, no
network calls.

## Stack

- React 18 + TypeScript + Vite
- Material UI
- Dexie over IndexedDB (local database)
- Web Crypto API (AES-256-GCM) + Argon2id via `hash-wasm`

## How it protects your data

- You pick a **master password**. Envaulte generates a random 256-bit **vault key** that encrypts
  every record with AES-GCM.
- The vault key is wrapped by a key derived from your master password with **Argon2id** (memory-
  hard, resistant to GPU/ASIC cracking). KDF parameters are stored per record, so they can be
  strengthened later without locking you out.
- Every record's ciphertext is bound to its identity via **AES-GCM additional authenticated data**,
  so blobs can't be swapped or moved in the database undetected.
- A one-time **recovery key** can reset a forgotten master password without exposing your data.
- The master password is discarded after unlock; the vault key is cleared on lock, logout, or
  after 5 minutes of inactivity.
- Copied secrets auto-clear from the clipboard after 20 seconds. A strict Content-Security-Policy
  hardens against XSS.

## Data model

- **Groups** organize items (e.g. a bank, a service, a category).
- **Items** are typed: `login`, `card`, `bankAccount`, `pin`, `secureNote`, `identity`. Each item
  holds dynamic fields you can mark secret (masked, reveal-on-demand) or plain.

## Getting started

1. `npm install`
2. `npm run dev` and open the local Vite URL
3. `npm run build` for a production bundle
4. `npm test` to run the crypto + migration test suite

## Backups

Use the **Backup** button to export an encrypted backup file (encrypted under a passphrase you
choose, independent of your master password) or to import one. Plaintext is never written to disk.

## Upgrading from earlier versions

Vaults created before this release open automatically with **no data loss**. On the first unlock,
Envaulte transparently upgrades the key derivation to Argon2id and migrates old bank/credential
records into the generalized group/item model.

## Recovery note

Envaulte does not use date of birth or home pincode as a reset secret — those are low-entropy
personal facts that would materially weaken the vault. It uses a generated recovery key instead.

## Security caveat (repository history)

An earlier commit accidentally tracked a `.env` file containing a live recovery key. As of
2026-07-07 the git history on all branches has been **rewritten to purge it** (via `git filter-repo`,
and the remote was reset), so the key is no longer present in history. It should still be treated as
compromised: rotate it if any vault you use is still protected by it (v3 vaults use a different
24-word recovery-phrase scheme and are unaffected). See `decisions.md` (EV-007, EV-024).

## Limitations

- A browser app, not a hardened native password manager. Data is tied to the current browser
  profile on the current device.
- Clearing browser storage removes the vault.
- Losing both the master password and the recovery key means the vault cannot be recovered.

See [`architecture.md`](./architecture.md) for the full design and [`decisions.md`](./decisions.md)
for the rationale behind each choice.

## License

Licensed under the [Apache License 2.0](./LICENSE) — permissive use with an explicit patent grant.
Bundled third-party notices (e.g. brand logos) are listed in [`NOTICE`](./NOTICE).
