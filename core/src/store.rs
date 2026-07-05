//! Per-profile CRDT store (EV-009 sync model).
//!
//! Each profile is an Automerge document. Every local mutation produces one or
//! more Automerge *changes*; we serialize those changes, encrypt them under the
//! profile's DEK (AES-256-GCM, AAD-bound to the profile id), and hand back an
//! opaque blob. Those blobs are what gets persisted locally and synced to the
//! zero-knowledge server — the server never sees plaintext or even the CRDT
//! structure. Peers pull blobs, decrypt, and `apply` them; Automerge merges
//! conflict-free.

use automerge::{AutoCommit, ChangeHash};
use autosurgeon::{hydrate, reconcile};

use crate::crypto::{aead_decrypt, aead_encrypt, KEY_LEN};
use crate::error::CoreError;
use crate::model::{Group, Item, ProfileDoc};

pub struct ProfileStore {
    doc: AutoCommit,
    dek: [u8; KEY_LEN],
    profile_id: String,
}

impl ProfileStore {
    /// Create a new, empty profile document. Returns the store plus the initial
    /// encrypted change blob (which must be persisted/synced to reproduce it).
    pub fn create(
        profile_id: impl Into<String>,
        dek: [u8; KEY_LEN],
        name: impl Into<String>,
    ) -> Result<(Self, Vec<u8>), CoreError> {
        let profile_id = profile_id.into();
        let mut store = Self {
            doc: AutoCommit::new(),
            dek,
            profile_id,
        };
        let initial = ProfileDoc {
            name: name.into(),
            updated_at: String::new(),
            ..Default::default()
        };
        // Reconcile directly: the doc is empty, so there is nothing to hydrate yet.
        let heads_before: Vec<ChangeHash> = store.doc.get_heads();
        reconcile(&mut store.doc, &initial).map_err(|_| CoreError::Serialization)?;
        let blob = store.encrypt_changes_since(&heads_before)?;
        Ok((store, blob))
    }

    /// Rebuild a profile store from its encrypted change blobs (e.g. loaded from
    /// local storage or pulled from the server). Order-independent: Automerge
    /// merges the change set regardless of application order.
    pub fn load(
        profile_id: impl Into<String>,
        dek: [u8; KEY_LEN],
        blobs: &[Vec<u8>],
    ) -> Result<Self, CoreError> {
        let profile_id = profile_id.into();
        let mut doc = AutoCommit::new();
        for blob in blobs {
            let changes = decrypt_blob(&dek, &profile_id, blob)?;
            doc.load_incremental(&changes)
                .map_err(|_| CoreError::Decryption)?;
        }
        Ok(Self {
            doc,
            dek,
            profile_id,
        })
    }

    /// Materialize the current contents.
    pub fn snapshot(&self) -> Result<ProfileDoc, CoreError> {
        hydrate(&self.doc).map_err(|_| CoreError::Serialization)
    }

    pub fn upsert_group(&mut self, group: Group) -> Result<Vec<u8>, CoreError> {
        self.commit(|doc| {
            doc.groups.insert(group.id.clone(), group.clone());
        })
    }

    pub fn delete_group(&mut self, group_id: &str) -> Result<Vec<u8>, CoreError> {
        self.commit(|doc| {
            doc.groups.remove(group_id);
            doc.items.retain(|_, item| item.group_id != group_id);
        })
    }

    pub fn upsert_item(&mut self, item: Item) -> Result<Vec<u8>, CoreError> {
        self.commit(|doc| {
            doc.items.insert(item.id.clone(), item.clone());
        })
    }

    pub fn delete_item(&mut self, item_id: &str) -> Result<Vec<u8>, CoreError> {
        self.commit(|doc| {
            doc.items.remove(item_id);
        })
    }

    /// Apply a change blob produced by another device. Merges conflict-free.
    pub fn apply_encrypted_change(&mut self, blob: &[u8]) -> Result<(), CoreError> {
        let changes = decrypt_blob(&self.dek, &self.profile_id, blob)?;
        self.doc
            .load_incremental(&changes)
            .map_err(|_| CoreError::Decryption)?;
        Ok(())
    }

    /// Apply a mutation to the hydrated model, reconcile it back into the CRDT,
    /// and return the encrypted blob of just the changes this mutation produced.
    fn commit<F: FnOnce(&mut ProfileDoc)>(&mut self, mutate: F) -> Result<Vec<u8>, CoreError> {
        let heads_before: Vec<ChangeHash> = self.doc.get_heads();

        let mut snap = self.snapshot()?;
        mutate(&mut snap);
        reconcile(&mut self.doc, &snap).map_err(|_| CoreError::Serialization)?;

        self.encrypt_changes_since(&heads_before)
    }

    /// Serialize + encrypt the changes made since `heads_before`.
    fn encrypt_changes_since(&mut self, heads_before: &[ChangeHash]) -> Result<Vec<u8>, CoreError> {
        let mut change_bytes = Vec::new();
        for change in self.doc.get_changes(heads_before) {
            change_bytes.extend_from_slice(change.raw_bytes());
        }
        encrypt_blob(&self.dek, &self.profile_id, &change_bytes)
    }
}

fn change_aad(profile_id: &str) -> String {
    format!("envaulte:change:{profile_id}")
}

fn encrypt_blob(
    dek: &[u8; KEY_LEN],
    profile_id: &str,
    changes: &[u8],
) -> Result<Vec<u8>, CoreError> {
    aead_encrypt(dek, changes, change_aad(profile_id).as_bytes())
}

fn decrypt_blob(
    dek: &[u8; KEY_LEN],
    profile_id: &str,
    blob: &[u8],
) -> Result<Vec<u8>, CoreError> {
    aead_decrypt(dek, blob, change_aad(profile_id).as_bytes())
}
