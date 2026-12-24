//! RightPass Apple credential provider core: the Rust half of the iOS AutoFill extension and the Apple app.
//!
//! The decisions are in `rightkit-vault-provider` and the C ABI is `rightkit-vault-provider-ffi`: this crate is the static
//! library the Apple targets link. It holds only what is RightPass's own, `layout` (this app's names for its vault file and
//! fields), and states it once to the C ABI.
//!
//! The C header is the FFI crate's `include/rightkit_vault_provider_ffi.h`. Nothing here has been built or run on a device.
//! `apple/README.md` lists what must be checked on one.


rightkit_vault_provider_ffi::export_layout_abi!(rightkit_vault_provider::Layout::standard);
