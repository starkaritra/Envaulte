# Security Policy

Envaulte is a personal vault: it stores passwords, PINs, cards, bank details, notes, and identity
documents. Security is the whole point of the product, so this document states plainly **how it
protects your data, what it deliberately does *not* protect against, and how to report a problem.**
We would rather be honest about the edges than imply a guarantee we can't keep.

> Plain-language note: a few unavoidable technical terms appear below. Each is explained in ordinary
> words the first time it shows up.

## Reporting a vulnerability

**Please report security issues privately — do not open a public issue.**

Use **GitHub's private vulnerability reporting**: go to the repository's **Security** tab →
**Report a vulnerability** (this opens a private advisory visible only to the maintainer and you).

> Maintainer note: enable this once at **Settings → Code security → Private vulnerability reporting**.

What to include: a description, the steps to reproduce, the impact you believe it has, and any
proof-of-concept. Please give us a reasonable window to fix the issue before disclosing it publicly
(coordinated disclosure).

This is an independent, volunteer-maintained project: there is **no paid bug bounty**, and fixes are
made on a best-effort basis. We will acknowledge valid reports and credit reporters who want it.

## Supported versions

Envaulte is pre-1.0 and ships as a rolling release. Only the **latest released version** receives
security fixes. Older builds are not patched — update to the latest version.

## The security model in one paragraph

Your secrets are encrypted **on your device**, and only ciphertext (scrambled, unreadable data)
ever leaves it. The master key is derived from a 24-word **recovery phrase** (a standard BIP39
mnemonic — the same kind hardware crypto wallets use) that never leaves your device and is the sole
cold backup. For everyday use you unlock with a **master password**, which is run through a
deliberately slow, memory-hungry function (**Argon2id**) so that guessing it is expensive. If you
enable sync, the server is a **zero-knowledge relay**: it can store and forward your encrypted blobs
but can never read them, because it never sees your keys or plaintext.

## How the keys fit together (envelope encryption)

"Envelope encryption" means keys wrap other keys, like nested sealed envelopes — you only need the
outermost secret to open the chain.

```
24-word recovery phrase (cold root, 256 bits of entropy)
   │  BIP39 seed → HKDF-SHA256 (splits one seed into independent keys)
   ├──→ Account Ed25519 keypair      → proves account ownership to the sync server
   └──→ Root Master Key (RMK)        → never leaves the device
            │  AES-256-GCM (wrap)
            └──→ per-profile Data Encryption Key (DEK)
                     │  AES-256-GCM (encrypt)
                     └──→ your encrypted vault records (Automerge CRDT change blobs)

Daily unlock:  master password ──Argon2id(64 MiB, t=3, p=1)──► wrapping key
                                                               └─ unwraps {RMK, account seed}
Device pairing (QR): {RMK, account seed} ──AEAD under a short PIN──► QR bundle → new device
                     (the recovery phrase is NEVER included in the QR)
```

- **Randomness:** all keys, salts, and nonces come from the operating system's cryptographically
  secure generator (`OsRng`).
- **Ciphers:** AES-256-GCM for all data/key encryption (authenticated — tampering is detected);
  Argon2id for password stretching; Ed25519 for sync authentication; HKDF-SHA256 for key splitting.
- **AAD binding:** every encrypted blob authenticates an "Additional Authenticated Data" label tying
  it to its purpose and identity (e.g. `envaulte:dek:<profile-id>`, `envaulte:change:<profile-id>`).
  This means ciphertext cannot be silently swapped, relocated, or replayed into another profile.
- **Changing the master password** only re-wraps the local copy of the root keys; your data and its
  keys are untouched, so it is instant and lossless.

## The sync relay is zero-knowledge

Sync is optional. When enabled, it uses a Cloudflare Worker backed by a D1 database that stores
**only opaque ciphertext**, keyed by your account's public key:

- **Your account *is* an Ed25519 public key** — there is no email, username, or password on the
  server. You authenticate by signing a one-time random challenge with your private key.
- The server stores encrypted CRDT change blobs and wrapped DEKs. It **never sees** plaintext, your
  keys, or even the structure of your data.
- Because everything stored is already ciphertext and every request is authenticated, the API uses
  permissive CORS by design.

## What Envaulte protects against

- **A compromised or malicious sync server, or a full database dump:** the attacker gets only
  ciphertext keyed by public keys — no plaintext and no keys.
- **A network eavesdropper (man-in-the-middle):** transport is HTTPS, and the payloads are already
  ciphertext regardless.
- **A stolen synced blob or exported backup:** useless without the DEK → RMK → recovery phrase, or
  the master password.
- **Ciphertext tampering, swapping, or replay:** AES-GCM authentication plus AAD identity-binding
  detects and rejects it.
- **Offline guessing of the master password:** Argon2id's memory-hardness (64 MiB per guess) makes
  large-scale brute force costly — *proportional to how strong your password is*.
- **Casual local snooping while you're away:** the master password is dropped from memory after
  unlock, in-memory keys are zeroized, the vault auto-locks after 5 minutes of inactivity, and the
  clipboard is auto-cleared after a copy. A strict Content-Security-Policy blocks unexpected network
  calls and inline script injection.

## What Envaulte does NOT protect against (be honest with yourself)

- **A compromised device while the vault is unlocked.** Malware, a keylogger, or a hostile OS can
  read your master password as you type it and your secrets while they are decrypted in memory. No
  browser/app vault can defend against an attacker who owns the machine.
- **A weak master password.** Argon2id raises the cost per guess, but if an attacker copies the
  encrypted blob off your device *and* your password is weak or reused, it can still be cracked
  offline. Use a strong, unique master password.
- **Malicious browser extensions, a CSP bypass, or a supply-chain compromise** of a dependency.
  These are mitigated (strict CSP, no `eval`, pinned dependencies) but not eliminated — code running
  in the same page context could read plaintext in memory.
- **Loss of your secrets.** If you lose **both** the master password **and** the recovery phrase,
  your vault is unrecoverable. There is no backdoor, no reset link, and no maintainer copy — that is
  the point.
- **Phishing or coercion.** Anyone who tricks or forces you into revealing your recovery phrase, or
  the pairing PIN alongside the QR code, gets in. Treat the recovery phrase like the master key it is.
- **Metadata.** A sync server operator can observe your account public key, the number and IDs of
  your profiles, and the size and timing of synced blobs (traffic analysis). It cannot see contents.
- **Availability.** The sync relay can be rate-limited, taken down, or unavailable; your **local**
  vault keeps working offline regardless, but cross-device sync would pause.
- **Post-quantum attackers.** AES-256 is considered quantum-resistant, but Ed25519 (used only for
  sync *authentication*, not data confidentiality) is not. A future quantum adversary could forge
  sync auth, not decrypt your data.

## Intended use and boundaries

Envaulte is a **local-first personal vault**, not a hardened hardware security module, an
enterprise secrets manager, or a substitute for a security key. It has **not** undergone an
independent third-party security audit. Use it with a strong master password, safeguard your
recovery phrase offline, and keep your device and browser trustworthy and up to date.

## Cryptography summary (for reviewers)

| Purpose | Primitive | Parameters |
| --- | --- | --- |
| Password stretching | Argon2id | 64 MiB memory, 3 iterations, parallelism 1, 32-byte output; salt + params stored per wrapped secret |
| Data & key encryption | AES-256-GCM | 12-byte random nonce per message; AAD identity-binding |
| Cold root / recovery | BIP39 mnemonic | 24 words (256-bit entropy), optional 25th-word passphrase |
| Key separation | HKDF-SHA256 | distinct context labels per derived key |
| Sync authentication | Ed25519 | account = public key; sign a one-time server challenge |
| Randomness | OS CSPRNG (`OsRng`) | keys, salts, nonces |

The cryptographic core is implemented once in Rust (`core/`) and reused across the desktop/mobile
(Tauri) and web (WASM) builds, so all platforms share the same audited-in-one-place logic. See
[`architecture.md`](./architecture.md) for the full design and [`decisions.md`](./decisions.md) for
the rationale behind each choice.
