//! Key hierarchy (EV-012).
//!
//! ```text
//! Recovery phrase (BIP39, cold root)
//!   ├─(HKDF "account")→ Account Ed25519 keypair   (backend auth)
//!   └─(HKDF "rmk")─────→ Root Master Key (RMK)     (never leaves device)
//!                           └─ wraps → per-profile DEK → encrypts profile data
//!
//! Daily unlock:  master password ─Argon2id→ Device Unlock Key ─wraps→ {RMK, account seed}
//! Pairing:       {RMK, account seed} ─AEAD under PIN→ QR bundle → new device
//! ```
//!
//! The recovery phrase is the single cold-backup artifact that reconstructs
//! BOTH the account identity (layer 1) and the data root (layer 2).

use bip39::Mnemonic;
use ed25519_dalek::SigningKey;
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::crypto::{
    aead_decrypt, aead_encrypt, argon2id_derive, random_array, KEY_LEN, SALT_LEN,
};
use crate::error::CoreError;

// HKDF context labels — distinct per derived key so the same seed never
// produces overlapping key material.
const HKDF_INFO_ACCOUNT: &[u8] = b"envaulte:v3:account-ed25519";
const HKDF_INFO_RMK: &[u8] = b"envaulte:v3:root-master-key";

// AAD labels bind wrapped material to its purpose/identity.
const AAD_DEK_PREFIX: &str = "envaulte:dek:";
const AAD_LOCAL: &[u8] = b"envaulte:local-secret";
const AAD_PAIRING: &[u8] = b"envaulte:pairing-bundle";

/// The deterministic roots derived from a recovery phrase. Zeroized on drop.
#[derive(ZeroizeOnDrop)]
pub struct RootKeys {
    /// Seed for the account Ed25519 signing key (used for zero-knowledge auth).
    account_seed: [u8; KEY_LEN],
    /// Root Master Key — wraps every per-profile DEK.
    rmk: [u8; KEY_LEN],
}

impl RootKeys {
    /// The account signing key (reconstructed on demand; not stored expanded).
    pub fn account_signing_key(&self) -> SigningKey {
        SigningKey::from_bytes(&self.account_seed)
    }

    /// The account public key bytes — the only identity the server ever sees.
    pub fn account_public_key(&self) -> [u8; 32] {
        self.account_signing_key().verifying_key().to_bytes()
    }

    pub fn rmk(&self) -> &[u8; KEY_LEN] {
        &self.rmk
    }

    /// Sign a message with the account key (Ed25519). Used to prove account
    /// ownership to the sync backend by signing a server-issued challenge.
    pub fn sign(&self, message: &[u8]) -> [u8; 64] {
        use ed25519_dalek::Signer;
        self.account_signing_key().sign(message).to_bytes()
    }
}

/// Generate a fresh 24-word recovery phrase.
pub fn generate_recovery_phrase() -> Result<String, CoreError> {
    let mut entropy = [0u8; 32]; // 256 bits => 24 words
    crate::crypto::random_bytes(&mut entropy);
    let mnemonic = Mnemonic::from_entropy(&entropy).map_err(|_| CoreError::InvalidMnemonic)?;
    entropy.zeroize();
    Ok(mnemonic.to_string())
}

/// Derive the deterministic root keys from a recovery phrase.
/// `passphrase` is the optional BIP39 25th-word (empty string if unused).
pub fn root_keys_from_phrase(phrase: &str, passphrase: &str) -> Result<RootKeys, CoreError> {
    let mnemonic = Mnemonic::parse(phrase).map_err(|_| CoreError::InvalidMnemonic)?;
    let seed = mnemonic.to_seed(passphrase); // [u8; 64]

    let hk = Hkdf::<Sha256>::new(None, &seed);
    let mut account_seed = [0u8; KEY_LEN];
    let mut rmk = [0u8; KEY_LEN];
    hk.expand(HKDF_INFO_ACCOUNT, &mut account_seed)
        .map_err(|_| CoreError::KeyDerivation)?;
    hk.expand(HKDF_INFO_RMK, &mut rmk)
        .map_err(|_| CoreError::KeyDerivation)?;

    Ok(RootKeys { account_seed, rmk })
}

// --- Per-profile data keys --------------------------------------------------

/// A wrapped (RMK-encrypted) profile data key, safe to persist/sync.
#[derive(Serialize, Deserialize, Clone)]
pub struct WrappedDek {
    pub profile_id: String,
    /// base64 of `nonce || ciphertext`.
    pub blob: String,
}

/// Generate a random per-profile Data Encryption Key.
pub fn new_profile_dek() -> [u8; KEY_LEN] {
    random_array::<KEY_LEN>()
}

/// Wrap a profile DEK under the RMK, binding it to the profile id via AAD.
pub fn wrap_dek(
    rmk: &[u8; KEY_LEN],
    dek: &[u8; KEY_LEN],
    profile_id: &str,
) -> Result<WrappedDek, CoreError> {
    let aad = format!("{AAD_DEK_PREFIX}{profile_id}");
    let blob = aead_encrypt(rmk, dek, aad.as_bytes())?;
    Ok(WrappedDek {
        profile_id: profile_id.to_string(),
        blob: b64(&blob),
    })
}

/// Unwrap a profile DEK, verifying it belongs to `profile_id`.
pub fn unwrap_dek(rmk: &[u8; KEY_LEN], wrapped: &WrappedDek) -> Result<[u8; KEY_LEN], CoreError> {
    let aad = format!("{AAD_DEK_PREFIX}{}", wrapped.profile_id);
    let blob = unb64(&wrapped.blob)?;
    let plain = aead_decrypt(rmk, &blob, aad.as_bytes())?;
    to_key(&plain)
}

// --- Local (per-device) unlock ----------------------------------------------

/// A device-local secret wrapped by the master password. Holds the salt so the
/// Argon2id derivation is reproducible on next unlock.
#[derive(Serialize, Deserialize, Clone)]
pub struct LocalWrapped {
    /// base64 Argon2id salt.
    pub salt: String,
    /// base64 of `nonce || ciphertext`.
    pub blob: String,
}

/// Wrap arbitrary secret bytes (e.g. RMK || account seed) under a master password.
pub fn wrap_local(master_password: &str, secret: &[u8]) -> Result<LocalWrapped, CoreError> {
    let salt = random_array::<SALT_LEN>();
    let dk = argon2id_derive(master_password.as_bytes(), &salt)?;
    let blob = aead_encrypt(&dk, secret, AAD_LOCAL)?;
    Ok(LocalWrapped {
        salt: b64(&salt),
        blob: b64(&blob),
    })
}

/// Unwrap a device-local secret with the master password.
pub fn unwrap_local(master_password: &str, wrapped: &LocalWrapped) -> Result<Vec<u8>, CoreError> {
    let salt = unb64(&wrapped.salt)?;
    let dk = argon2id_derive(master_password.as_bytes(), &salt)?;
    let blob = unb64(&wrapped.blob)?;
    aead_decrypt(&dk, &blob, AAD_LOCAL)
}

/// Wrap the root key material (RMK || account seed) under the master password
/// for daily per-device unlock. Changing the password only re-wraps this copy;
/// the underlying data keys are untouched.
pub fn wrap_roots_local(roots: &RootKeys, master_password: &str) -> Result<LocalWrapped, CoreError> {
    let mut secret = [0u8; 2 * KEY_LEN];
    secret[..KEY_LEN].copy_from_slice(&roots.rmk);
    secret[KEY_LEN..].copy_from_slice(&roots.account_seed);
    let wrapped = wrap_local(master_password, &secret);
    secret.zeroize();
    wrapped
}

/// Reconstruct the root keys from a locally-wrapped copy using the master password.
pub fn unwrap_roots_local(
    master_password: &str,
    wrapped: &LocalWrapped,
) -> Result<RootKeys, CoreError> {
    let mut bytes = unwrap_local(master_password, wrapped)?;
    if bytes.len() != 2 * KEY_LEN {
        bytes.zeroize();
        return Err(CoreError::Decryption);
    }
    let mut rmk = [0u8; KEY_LEN];
    let mut account_seed = [0u8; KEY_LEN];
    rmk.copy_from_slice(&bytes[..KEY_LEN]);
    account_seed.copy_from_slice(&bytes[KEY_LEN..]);
    bytes.zeroize();
    Ok(RootKeys { account_seed, rmk })
}

// --- Device pairing (QR) ----------------------------------------------------

/// Payload transferred during QR pairing. The recovery phrase is NEVER included.
#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct PairingPayload {
    pub rmk: [u8; KEY_LEN],
    pub account_seed: [u8; KEY_LEN],
}

/// Encrypt the pairing payload under a short PIN shown on the source device, so
/// a photographed QR code alone is useless without the PIN.
pub fn make_pairing_bundle(
    roots: &RootKeys,
    pin: &str,
) -> Result<LocalWrapped, CoreError> {
    let payload = PairingPayload {
        rmk: roots.rmk,
        account_seed: roots.account_seed,
    };
    let bytes = serde_json::to_vec(&payload).map_err(|_| CoreError::Serialization)?;
    let salt = random_array::<SALT_LEN>();
    let dk = argon2id_derive(pin.as_bytes(), &salt)?;
    let blob = aead_encrypt(&dk, &bytes, AAD_PAIRING)?;
    Ok(LocalWrapped {
        salt: b64(&salt),
        blob: b64(&blob),
    })
}

/// Open a pairing bundle on the new device using the PIN. Returns reconstructed roots.
pub fn open_pairing_bundle(bundle: &LocalWrapped, pin: &str) -> Result<RootKeys, CoreError> {
    let salt = unb64(&bundle.salt)?;
    let dk = argon2id_derive(pin.as_bytes(), &salt)?;
    let blob = unb64(&bundle.blob)?;
    let bytes = aead_decrypt(&dk, &blob, AAD_PAIRING).map_err(|_| CoreError::InvalidPairing)?;
    let payload: PairingPayload =
        serde_json::from_slice(&bytes).map_err(|_| CoreError::InvalidPairing)?;
    Ok(RootKeys {
        account_seed: payload.account_seed,
        rmk: payload.rmk,
    })
}

// --- helpers ----------------------------------------------------------------

fn to_key(bytes: &[u8]) -> Result<[u8; KEY_LEN], CoreError> {
    bytes.try_into().map_err(|_| CoreError::Decryption)
}

fn b64(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn unb64(s: &str) -> Result<Vec<u8>, CoreError> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(s)
        .map_err(|_| CoreError::Serialization)
}
