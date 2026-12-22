//! The C ABI the Apple extension links, called the way a C program calls it.
use std::ffi::{c_char, CString};

use rightkit_vault_provider::Status;
use rightpass_apple_ffi::ffi::{
    rpa_abi_version, rpa_buffer_free, rpa_generate_password, rpa_vault_close, rpa_vault_enrol,
    rpa_vault_fill_items, rpa_vault_identities, rpa_vault_open, RpaBuffer, RpaVault,
};

type TestResult = Result<(), Box<dyn std::error::Error>>;

fn empty() -> RpaBuffer {
    RpaBuffer {
        data: std::ptr::null_mut(),
        len: 0,
    }
}

#[test]
fn the_abi_version_is_two() {
    assert_eq!(rpa_abi_version(), 2);
}

#[test]
fn null_arguments_are_refused_not_followed() {
    let mut out = empty();
    let mut handle: *mut RpaVault = std::ptr::null_mut();
    // SAFETY: a null path and a null key with length 0 are the refusals under test; `handle` and `out` are valid.
    let status = unsafe { rpa_vault_open(std::ptr::null(), std::ptr::null(), 0, &mut handle) };
    assert_eq!(status, Status::InvalidArgument.code());
    assert!(handle.is_null());
    // SAFETY: a null handle is refused before use; `out` is valid for one buffer.
    let status = unsafe { rpa_vault_identities(std::ptr::null(), &mut out) };
    assert_eq!(status, Status::InvalidArgument.code());
    assert!(out.data.is_null() && out.len == 0);
    // SAFETY: a null handle is refused before use; `out` is valid for one buffer.
    let status = unsafe { rpa_vault_fill_items(std::ptr::null(), &mut out) };
    assert_eq!(status, Status::InvalidArgument.code());
    // SAFETY: NULL is documented as ignored.
    unsafe { rpa_vault_close(std::ptr::null_mut()) };
    // SAFETY: NULL is documented as ignored.
    unsafe { rpa_buffer_free(std::ptr::null_mut()) };
}

#[test]
fn a_missing_vault_file_answers_not_found_and_leaves_no_handle() -> TestResult {
    let path = CString::new("/nonexistent/rightpass-apple-ffi-test.vault")?;
    let key = [3u8; 32];
    let mut handle: *mut RpaVault = std::ptr::null_mut();
    // SAFETY: `path` is NUL-terminated, `key` is 32 readable bytes and `handle` is writable; all outlive the call.
    let status = unsafe { rpa_vault_open(path.as_ptr(), key.as_ptr(), key.len(), &mut handle) };
    assert_eq!(status, Status::NotFound.code());
    assert!(handle.is_null());
    Ok(())
}

#[test]
fn enrolment_of_a_missing_file_leaves_no_root_key() -> TestResult {
    let path = CString::new("/nonexistent/rightpass-apple-ffi-enrol.vault")?;
    let password = CString::new(["synthetic", "password"].join("-"))?;
    // A Secret Key made at run time, so the refusal under test is the missing file, not a malformed key.
    let kit_text = rightkit_password_vault::SecretKey::generate()?.to_kit_string();
    let kit = CString::new(kit_text.as_str())?;
    let mut out = empty();
    // SAFETY: the three strings are NUL-terminated and outlive the call; `out` is writable for one buffer.
    let status =
        unsafe { rpa_vault_enrol(path.as_ptr(), password.as_ptr(), kit.as_ptr(), &mut out) };
    assert_eq!(status, Status::NotFound.code());
    assert!(out.data.is_null() && out.len == 0);
    Ok(())
}

#[test]
fn a_returned_buffer_is_emptied_and_a_second_free_is_harmless() -> TestResult {
    let options = CString::new("{}")?;
    let mut out = empty();
    // SAFETY: `options` is NUL-terminated and outlives the call; `out` is writable for one buffer.
    let status = unsafe { rpa_generate_password(options.as_ptr(), &mut out) };
    assert_eq!(status, Status::Ok.code());
    assert!(!out.data.is_null() && out.len > 0);
    // SAFETY: `out` was filled by the library and not freed.
    unsafe { rpa_buffer_free(&mut out) };
    assert!(out.data.is_null() && out.len == 0);
    // SAFETY: an emptied buffer is documented as ignored.
    unsafe { rpa_buffer_free(&mut out) };
    Ok(())
}

#[test]
fn text_that_is_not_utf8_is_refused() {
    let bad = [0xffu8, 0xfe, 0x00];
    let mut out = empty();
    // SAFETY: `bad` is NUL-terminated and outlives the call; `out` is writable for one buffer.
    let status = unsafe { rpa_generate_password(bad.as_ptr().cast::<c_char>(), &mut out) };
    assert_eq!(status, Status::InvalidArgument.code());
    assert!(out.data.is_null() && out.len == 0);
}
