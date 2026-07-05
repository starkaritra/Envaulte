//! Integration tests for the per-profile CRDT store + encrypted sync.

use envaulte_core::keys::new_profile_dek;
use envaulte_core::model::{Field, Group, Item};
use envaulte_core::store::ProfileStore;

fn group(id: &str, name: &str) -> Group {
    Group {
        id: id.to_string(),
        name: name.to_string(),
        website: String::new(),
        color: "#0B5D55".to_string(),
        notes: String::new(),
        created_at: "t0".to_string(),
        updated_at: "t0".to_string(),
    }
}

fn item(id: &str, group_id: &str, label: &str, secret: &str) -> Item {
    Item {
        id: id.to_string(),
        group_id: group_id.to_string(),
        item_type: "login".to_string(),
        label: label.to_string(),
        fields: vec![Field {
            key: "Password".to_string(),
            value: secret.to_string(),
            secret: true,
        }],
        website: String::new(),
        notes: String::new(),
        favorite: false,
        created_at: "t0".to_string(),
        updated_at: "t0".to_string(),
    }
}

#[test]
fn create_add_and_snapshot() {
    let dek = new_profile_dek();
    let (mut store, _init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    store.upsert_group(group("g1", "Acme Bank")).unwrap();
    store.upsert_item(item("i1", "g1", "Net banking", "s3cret")).unwrap();

    let snap = store.snapshot().unwrap();
    assert_eq!(snap.name, "Personal");
    assert_eq!(snap.groups.len(), 1);
    assert_eq!(snap.items.get("i1").unwrap().fields[0].value, "s3cret");
}

#[test]
fn reload_from_encrypted_blobs_reproduces_state() {
    let dek = new_profile_dek();
    let (mut store, init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    let b1 = store.upsert_group(group("g1", "Acme")).unwrap();
    let b2 = store.upsert_item(item("i1", "g1", "Login", "pw")).unwrap();

    // Rebuild from the change-log blobs only.
    let reloaded = ProfileStore::load("p1", dek, &[init, b1, b2]).unwrap();
    assert_eq!(reloaded.snapshot().unwrap(), store.snapshot().unwrap());
}

#[test]
fn wrong_dek_cannot_decrypt_changes() {
    let dek = new_profile_dek();
    let (mut store, init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    let b1 = store.upsert_group(group("g1", "Acme")).unwrap();

    let wrong = new_profile_dek();
    assert!(ProfileStore::load("p1", wrong, &[init, b1]).is_err());
}

#[test]
fn change_blob_is_bound_to_profile_id() {
    let dek = new_profile_dek();
    let (mut store, init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    let b1 = store.upsert_group(group("g1", "Acme")).unwrap();
    // Same DEK but a different profile id => AAD mismatch => reject.
    assert!(ProfileStore::load("p2", dek, &[init, b1]).is_err());
}

#[test]
fn concurrent_edits_merge_conflict_free() {
    // Two devices share the same DEK and a common base (the initial doc).
    let dek = new_profile_dek();
    let (mut device_a, init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    let base = device_a.upsert_group(group("g1", "Acme")).unwrap();

    let mut device_b = ProfileStore::load("p1", dek, &[init, base]).unwrap();

    // Each device makes an independent, offline edit.
    let blob_a = device_a.upsert_item(item("i1", "g1", "From A", "aaa")).unwrap();
    let blob_b = device_b.upsert_item(item("i2", "g1", "From B", "bbb")).unwrap();

    // Exchange change blobs.
    device_a.apply_encrypted_change(&blob_b).unwrap();
    device_b.apply_encrypted_change(&blob_a).unwrap();

    // Both converge to the same state containing BOTH items.
    let snap_a = device_a.snapshot().unwrap();
    let snap_b = device_b.snapshot().unwrap();
    assert_eq!(snap_a, snap_b);
    assert_eq!(snap_a.items.len(), 2);
    assert!(snap_a.items.contains_key("i1"));
    assert!(snap_a.items.contains_key("i2"));
}

#[test]
fn delete_group_cascades_to_items() {
    let dek = new_profile_dek();
    let (mut store, _init) = ProfileStore::create("p1", dek, "Personal").unwrap();
    store.upsert_group(group("g1", "Acme")).unwrap();
    store.upsert_item(item("i1", "g1", "Login", "pw")).unwrap();
    store.delete_group("g1").unwrap();

    let snap = store.snapshot().unwrap();
    assert!(snap.groups.is_empty());
    assert!(snap.items.is_empty());
}
