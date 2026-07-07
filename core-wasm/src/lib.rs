//! WebAssembly bindings for `envaulte-core`.
//!
//! Exposes the key hierarchy and the per-profile CRDT store to JavaScript so the
//! React/PWA build runs on the exact same Rust logic as the Tauri desktop/mobile
//! shells. Encrypted change blobs cross the JS boundary as base64 strings; domain
//! objects (Group/Item/ProfileDoc) cross as JSON strings.

use std::collections::HashMap;

use base64::Engine;
use wasm_bindgen::prelude::*;

use envaulte_core::keys::{
    generate_recovery_phrase, make_pairing_bundle, new_profile_dek, open_pairing_bundle,
    root_keys_from_phrase, unwrap_dek, unwrap_roots_local, wrap_dek, wrap_roots_local, LocalWrapped,
    RootKeys, WrappedDek,
};
use envaulte_core::model::{Group, Item};
use envaulte_core::store::ProfileStore;

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

fn b64_encode(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn b64_decode(s: &str) -> Result<Vec<u8>, JsError> {
    base64::engine::general_purpose::STANDARD
        .decode(s)
        .map_err(err)
}

/// Generate a fresh 24-word recovery phrase.
#[wasm_bindgen(js_name = generateRecoveryPhrase)]
pub fn generate_recovery_phrase_js() -> Result<String, JsError> {
    generate_recovery_phrase().map_err(err)
}

/// The top-level handle: holds the derived root keys and the set of open
/// profile stores for one unlocked session.
#[wasm_bindgen]
pub struct Vault {
    roots: RootKeys,
    profiles: HashMap<String, ProfileStore>,
}

#[wasm_bindgen]
impl Vault {
    /// Unlock from a recovery phrase (+ optional BIP39 passphrase, "" if unused).
    #[wasm_bindgen(js_name = fromPhrase)]
    pub fn from_phrase(phrase: &str, passphrase: &str) -> Result<Vault, JsError> {
        Ok(Vault {
            roots: root_keys_from_phrase(phrase, passphrase).map_err(err)?,
            profiles: HashMap::new(),
        })
    }

    /// Daily unlock: reconstruct the vault from a locally-wrapped copy of the
    /// root keys using the master password.
    #[wasm_bindgen(js_name = fromLocal)]
    pub fn from_local(master_password: &str, local_wrapped_json: &str) -> Result<Vault, JsError> {
        let wrapped: LocalWrapped = serde_json::from_str(local_wrapped_json).map_err(err)?;
        Ok(Vault {
            roots: unwrap_roots_local(master_password, &wrapped).map_err(err)?,
            profiles: HashMap::new(),
        })
    }

    /// Device pairing (new device): reconstruct the vault from a QR pairing
    /// bundle (JSON `LocalWrapped`) and the short PIN shown on the source device.
    /// The recovery phrase is never transmitted; the bundle only carries the
    /// account keys, encrypted under the PIN.
    #[wasm_bindgen(js_name = fromPairing)]
    pub fn from_pairing(bundle_json: &str, pin: &str) -> Result<Vault, JsError> {
        let bundle: LocalWrapped = serde_json::from_str(bundle_json).map_err(err)?;
        Ok(Vault {
            roots: open_pairing_bundle(&bundle, pin).map_err(err)?,
            profiles: HashMap::new(),
        })
    }

    /// Device pairing (source device): produce a pairing bundle (JSON
    /// `LocalWrapped`) that carries the account keys encrypted under `pin`, to be
    /// rendered as a QR code. A photographed QR alone is useless without the PIN.
    #[wasm_bindgen(js_name = makePairingBundle)]
    pub fn make_pairing_bundle_js(&self, pin: &str) -> Result<String, JsError> {
        let bundle = make_pairing_bundle(&self.roots, pin).map_err(err)?;
        serde_json::to_string(&bundle).map_err(err)
    }

    /// Produce a locally-wrapped copy of the root keys under `master_password`,
    /// to persist for future daily unlocks. Returns a JSON `LocalWrapped`.
    #[wasm_bindgen(js_name = wrapLocal)]
    pub fn wrap_local_js(&self, master_password: &str) -> Result<String, JsError> {
        let wrapped = wrap_roots_local(&self.roots, master_password).map_err(err)?;
        serde_json::to_string(&wrapped).map_err(err)
    }

    /// Sign a server-issued challenge (base64) with the account key, proving
    /// account ownership to the zero-knowledge backend without revealing anything.
    #[wasm_bindgen(js_name = signChallenge)]
    pub fn sign_challenge(&self, nonce_b64: &str) -> Result<String, JsError> {
        let nonce = b64_decode(nonce_b64)?;
        let signature = self.roots.sign(&nonce);
        Ok(b64_encode(&signature))
    }

    /// Hex-encoded account public key — the only identity the server ever sees.
    #[wasm_bindgen(js_name = accountPublicKeyHex)]
    pub fn account_public_key_hex(&self) -> String {
        hex::encode(self.roots.account_public_key())
    }

    /// Create a new profile. Returns a JSON `{ wrappedDek, blob }` — persist the
    /// wrapped DEK and the initial change blob (base64) to reproduce the profile.
    #[wasm_bindgen(js_name = createProfile)]
    pub fn create_profile(&mut self, profile_id: String, name: String) -> Result<String, JsError> {
        let dek = new_profile_dek();
        let wrapped = wrap_dek(self.roots.rmk(), &dek, &profile_id).map_err(err)?;
        let (store, blob) = ProfileStore::create(profile_id.clone(), dek, name).map_err(err)?;
        self.profiles.insert(profile_id, store);
        serde_json::to_string(&CreateResult {
            wrapped_dek: wrapped,
            blob: b64_encode(&blob),
        })
        .map_err(err)
    }

    /// Open an existing profile from its wrapped DEK (JSON) and its change blobs
    /// (base64 strings, any order).
    #[wasm_bindgen(js_name = openProfile)]
    pub fn open_profile(
        &mut self,
        wrapped_dek_json: &str,
        blobs_b64: Vec<String>,
    ) -> Result<(), JsError> {
        let wrapped: WrappedDek = serde_json::from_str(wrapped_dek_json).map_err(err)?;
        let dek = unwrap_dek(self.roots.rmk(), &wrapped).map_err(err)?;
        let mut blobs = Vec::with_capacity(blobs_b64.len());
        for b in &blobs_b64 {
            blobs.push(b64_decode(b)?);
        }
        let store = ProfileStore::load(wrapped.profile_id.clone(), dek, &blobs).map_err(err)?;
        self.profiles.insert(wrapped.profile_id, store);
        Ok(())
    }

    /// Insert/update a group. `group_json` is a serialized `Group`. Returns the
    /// base64 change blob to persist/sync.
    #[wasm_bindgen(js_name = upsertGroup)]
    pub fn upsert_group(&mut self, profile_id: &str, group_json: &str) -> Result<String, JsError> {
        let group: Group = serde_json::from_str(group_json).map_err(err)?;
        let store = self.store_mut(profile_id)?;
        let blob = store.upsert_group(group).map_err(err)?;
        Ok(b64_encode(&blob))
    }

    /// Insert/update an item. `item_json` is a serialized `Item`.
    #[wasm_bindgen(js_name = upsertItem)]
    pub fn upsert_item(&mut self, profile_id: &str, item_json: &str) -> Result<String, JsError> {
        let item: Item = serde_json::from_str(item_json).map_err(err)?;
        let store = self.store_mut(profile_id)?;
        let blob = store.upsert_item(item).map_err(err)?;
        Ok(b64_encode(&blob))
    }

    #[wasm_bindgen(js_name = deleteGroup)]
    pub fn delete_group(&mut self, profile_id: &str, group_id: &str) -> Result<String, JsError> {
        let store = self.store_mut(profile_id)?;
        let blob = store.delete_group(group_id).map_err(err)?;
        Ok(b64_encode(&blob))
    }

    #[wasm_bindgen(js_name = deleteItem)]
    pub fn delete_item(&mut self, profile_id: &str, item_id: &str) -> Result<String, JsError> {
        let store = self.store_mut(profile_id)?;
        let blob = store.delete_item(item_id).map_err(err)?;
        Ok(b64_encode(&blob))
    }

    /// Apply a change blob (base64) produced by another device. Merges conflict-free.
    #[wasm_bindgen(js_name = applyChange)]
    pub fn apply_change(&mut self, profile_id: &str, blob_b64: &str) -> Result<(), JsError> {
        let blob = b64_decode(blob_b64)?;
        let store = self.store_mut(profile_id)?;
        store.apply_encrypted_change(&blob).map_err(err)
    }

    /// Materialize a profile's contents as a JSON `ProfileDoc`.
    #[wasm_bindgen(js_name = snapshot)]
    pub fn snapshot(&self, profile_id: &str) -> Result<String, JsError> {
        let store = self
            .profiles
            .get(profile_id)
            .ok_or_else(|| JsError::new("profile not open"))?;
        let doc = store.snapshot().map_err(err)?;
        serde_json::to_string(&doc).map_err(err)
    }

    fn store_mut(&mut self, profile_id: &str) -> Result<&mut ProfileStore, JsError> {
        self.profiles
            .get_mut(profile_id)
            .ok_or_else(|| JsError::new("profile not open"))
    }
}

#[derive(serde::Serialize)]
struct CreateResult {
    #[serde(rename = "wrappedDek")]
    wrapped_dek: WrappedDek,
    blob: String,
}
