//! Vault domain model (EV-009). Mirrors the v2 TypeScript model so the React UI
//! and the migration path stay 1:1, but expressed as CRDT-reconcilable Rust
//! structs. A `Profile` is the top-level container; each profile is persisted
//! as its own Automerge document (see `store`).
//!
//! Collections are keyed maps (id -> value) rather than vectors so concurrent
//! inserts/removes on different devices merge cleanly instead of colliding on
//! positional indices.

use std::collections::HashMap;

use autosurgeon::{Hydrate, Reconcile};
use serde::{Deserialize, Serialize};

/// A single typed field inside an item. `secret` fields are masked in the UI.
#[derive(Reconcile, Hydrate, Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Field {
    pub key: String,
    pub value: String,
    pub secret: bool,
}

/// A container that groups items (e.g. a bank, a service, a category).
#[derive(Reconcile, Hydrate, Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub id: String,
    pub name: String,
    pub website: String,
    pub color: String,
    pub notes: String,
    pub created_at: String,
    pub updated_at: String,
}

/// A secret record. `item_type` is one of the `VaultItemType` values
/// (login|card|bankAccount|pin|secureNote|identity); kept as a string so the
/// CRDT schema is stable if new types are added.
#[derive(Reconcile, Hydrate, Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub group_id: String,
    pub item_type: String,
    pub label: String,
    pub fields: Vec<Field>,
    pub website: String,
    pub notes: String,
    pub favorite: bool,
    pub created_at: String,
    pub updated_at: String,
}

/// The full materialized contents of one profile's Automerge document.
#[derive(Reconcile, Hydrate, Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDoc {
    pub name: String,
    pub groups: HashMap<String, Group>,
    pub items: HashMap<String, Item>,
    pub updated_at: String,
}
