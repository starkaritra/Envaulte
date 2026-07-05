# Envaulte Roadmap

## Done in this release (v0.2)

- Rebrand to Envaulte; generalized `VaultGroup` + typed `VaultItem` model
- Argon2id key derivation (replacing PBKDF2), with legacy read + upgrade-on-unlock
- Versioned crypto packets + AES-GCM AAD record binding
- Master password dropped from memory; inactivity auto-lock
- Clipboard auto-clear; password strength meter
- Edit flows for groups and items
- Encrypted export/import backups
- Strict Content-Security-Policy
- Crypto + migration test suite (Vitest)

## Near term

- TOTP/2FA code generation from stored seeds
- Tag/favorite filtering and richer search
- Configurable auto-lock timeout in a settings panel
- Per-item password history

## Mid term

- Desktop packaging with Tauri (OS keychain-assisted unlock, header-based CSP)
- Offline breach check (k-anonymity range query against a local dataset)
- Secure attachments for account documents
- Audit history for local changes
- Multi-profile support on one device

## Long term

- WebAuthn / passkey-assisted unlock
- Optional end-to-end-encrypted sync behind a proper backend
- Family/team vault sharing with explicit permission boundaries
- Signed release pipeline and publish automation
