//! Integration tests for the EV-012 key hierarchy.

use envaulte_core::crypto::{aead_decrypt, aead_encrypt};
use envaulte_core::keys::{
    generate_recovery_phrase, make_pairing_bundle, new_profile_dek, open_pairing_bundle,
    root_keys_from_phrase, unwrap_dek, unwrap_local, unwrap_roots_local, wrap_dek, wrap_local,
    wrap_roots_local,
};

fn phrase() -> String {
    generate_recovery_phrase().expect("phrase")
}

#[test]
fn recovery_phrase_is_24_words_and_deterministic() {
    let p = phrase();
    assert_eq!(p.split_whitespace().count(), 24);

    let a = root_keys_from_phrase(&p, "").unwrap();
    let b = root_keys_from_phrase(&p, "").unwrap();
    // Same phrase => same account identity and same RMK.
    assert_eq!(a.account_public_key(), b.account_public_key());
    assert_eq!(a.rmk(), b.rmk());
}

#[test]
fn different_phrases_yield_different_roots() {
    let a = root_keys_from_phrase(&phrase(), "").unwrap();
    let b = root_keys_from_phrase(&phrase(), "").unwrap();
    assert_ne!(a.account_public_key(), b.account_public_key());
    assert_ne!(a.rmk(), b.rmk());
}

#[test]
fn account_signing_key_produces_stable_public_key() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let sk = roots.account_signing_key();
    assert_eq!(sk.verifying_key().to_bytes(), roots.account_public_key());
}

#[test]
fn dek_wrap_unwrap_round_trip() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let dek = new_profile_dek();
    let wrapped = wrap_dek(roots.rmk(), &dek, "profile-1").unwrap();
    let unwrapped = unwrap_dek(roots.rmk(), &wrapped).unwrap();
    assert_eq!(dek, unwrapped);
}

#[test]
fn dek_is_bound_to_profile_id() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let dek = new_profile_dek();
    let mut wrapped = wrap_dek(roots.rmk(), &dek, "profile-1").unwrap();
    // Relabel the wrapped DEK as a different profile => AAD mismatch => fail.
    wrapped.profile_id = "profile-attacker".to_string();
    assert!(unwrap_dek(roots.rmk(), &wrapped).is_err());
}

#[test]
fn profile_data_round_trips_under_dek() {
    let dek = new_profile_dek();
    let secret = b"bank PIN: 4291; card CVV: 118";
    let blob = aead_encrypt(&dek, secret, b"envaulte:profile:profile-1").unwrap();
    let back = aead_decrypt(&dek, &blob, b"envaulte:profile:profile-1").unwrap();
    assert_eq!(&back, secret);
}

#[test]
fn full_recovery_from_phrase_only() {
    // Device 1: create everything.
    let p = phrase();
    let roots = root_keys_from_phrase(&p, "").unwrap();
    let dek = new_profile_dek();
    let wrapped = wrap_dek(roots.rmk(), &dek, "profile-1").unwrap();
    let ciphertext = aead_encrypt(&dek, b"top secret", b"envaulte:profile:profile-1").unwrap();

    // All devices lost. Recover using ONLY the phrase + the (server-held) wrapped
    // DEK and ciphertext blobs — no other device secret.
    let recovered_roots = root_keys_from_phrase(&p, "").unwrap();
    let recovered_dek = unwrap_dek(recovered_roots.rmk(), &wrapped).unwrap();
    let plaintext = aead_decrypt(&recovered_dek, &ciphertext, b"envaulte:profile:profile-1").unwrap();
    assert_eq!(&plaintext, b"top secret");
    assert_eq!(recovered_roots.account_public_key(), roots.account_public_key());
}

#[test]
fn local_unlock_round_trip_and_wrong_password() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let wrapped = wrap_local("correct-horse-battery", roots.rmk()).unwrap();
    let back = unwrap_local("correct-horse-battery", &wrapped).unwrap();
    assert_eq!(&back, roots.rmk());
    assert!(unwrap_local("wrong-password", &wrapped).is_err());
}

#[test]
fn changing_master_password_does_not_change_data_keys() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    // Two different local wraps of the same RMK under two passwords.
    let w1 = wrap_local("old-password", roots.rmk()).unwrap();
    let w2 = wrap_local("new-password", roots.rmk()).unwrap();
    let r1 = unwrap_local("old-password", &w1).unwrap();
    let r2 = unwrap_local("new-password", &w2).unwrap();
    // Both recover the identical RMK => data keys untouched by password change.
    assert_eq!(r1, r2);
}

#[test]
fn pairing_bundle_transfers_roots_with_correct_pin() {
    let p = phrase();
    let roots = root_keys_from_phrase(&p, "").unwrap();
    let bundle = make_pairing_bundle(&roots, "8261").unwrap();

    let paired = open_pairing_bundle(&bundle, "8261").unwrap();
    assert_eq!(paired.rmk(), roots.rmk());
    assert_eq!(paired.account_public_key(), roots.account_public_key());
}

#[test]
fn pairing_bundle_rejects_wrong_pin() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let bundle = make_pairing_bundle(&roots, "8261").unwrap();
    assert!(open_pairing_bundle(&bundle, "0000").is_err());
}

#[test]
fn local_roots_round_trip_reconstructs_account_and_rmk() {
    let p = phrase();
    let roots = root_keys_from_phrase(&p, "").unwrap();
    let wrapped = wrap_roots_local(&roots, "master-pw").unwrap();

    let reconstructed = unwrap_roots_local("master-pw", &wrapped).unwrap();
    assert_eq!(reconstructed.rmk(), roots.rmk());
    assert_eq!(
        reconstructed.account_public_key(),
        roots.account_public_key()
    );
    // And matches a fresh derivation from the phrase.
    let from_phrase = root_keys_from_phrase(&p, "").unwrap();
    assert_eq!(reconstructed.rmk(), from_phrase.rmk());
}

#[test]
fn local_roots_reject_wrong_master_password() {
    let roots = root_keys_from_phrase(&phrase(), "").unwrap();
    let wrapped = wrap_roots_local(&roots, "right-pw").unwrap();
    assert!(unwrap_roots_local("wrong-pw", &wrapped).is_err());
}
