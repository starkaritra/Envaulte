//! Error type for the Envaulte core. Deliberately coarse: decryption/auth
//! failures never reveal *why* (padding, tag, aad) to avoid oracle leaks.

use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("encryption failed")]
    Encryption,
    #[error("decryption or authentication failed")]
    Decryption,
    #[error("key derivation failed")]
    KeyDerivation,
    #[error("invalid recovery phrase")]
    InvalidMnemonic,
    #[error("invalid or corrupt pairing bundle")]
    InvalidPairing,
    #[error("serialization failed")]
    Serialization,
}
