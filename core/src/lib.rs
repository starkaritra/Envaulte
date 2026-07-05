//! Envaulte core — shared cryptographic + vault logic compiled once and reused
//! across the Tauri desktop/mobile shells and the WASM/PWA build.
//!
//! This crate currently implements the EV-012 key hierarchy and envelope
//! encryption. The CRDT (Automerge) model and Cloudflare sync client land in
//! subsequent slices; they will build on the keys exposed here.

pub mod crypto;
pub mod error;
pub mod keys;
pub mod model;
pub mod store;

pub use error::CoreError;
