//! The CTAP2 CBOR reader and writer live in `rightkit_passkeys::plugin::cbor`. This module re-exports them so the
//! ceremony and the COM glue keep their paths. It holds no logic.

pub use rightkit_passkeys::plugin::cbor::{
    array_header, boolean, bstr, decode, int, map_header, tstr, uint, CborError, Value, MAX_DEPTH,
    MAX_ITEMS,
};
