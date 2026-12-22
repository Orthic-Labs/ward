//! The JNI boundary: the only file of this crate with exported native symbols.
//!
//! There is **no `unsafe` block here**. jni 0.22's `EnvUnowned::with_env` is the safe way to implement a native method
//! (it catches a panic in the closure instead of unwinding into the JVM), and every `Env` call used below is a safe
//! function. The one thing that counts as unsafe code is `#[no_mangle]` itself, which is why this crate cannot take the
//! workspace's `unsafe_code = "forbid"` (see the note in `Cargo.toml`) and why every other file of the crate forbids
//! unsafe code by its own attribute. If a later change needs an `unsafe` block in this file, it goes in a function of its
//! own with a `SAFETY:` comment naming the invariant it relies on.
//!
//! The Kotlin counterpart is `com.orthiclabs.rightpass.android.NativeVault` (a Kotlin `object`, `@JvmStatic external fun`),
//! so the symbols are `Java_com_orthiclabs_rightpass_android_NativeVault_<method>`. Rename neither side alone.
//!
//! | Method | Needs the root key | Returns | Does |
//! | --- | --- | --- | --- |
//! | `nativeAbiVersion` | no | Int | the ABI version (2) |
//! | `nativeRelyingParty` | no | JSON | the relying party a WebAuthn request names |
//! | `nativeDecideAppBinding` | no | JSON | whether an assetlinks file binds a package and certificate |
//! | `nativeGenerate` | no | JSON | a generated password from options JSON |
//! | `nativeEnrol` | no (password and Secret Key) | ByteArray | the root key, once, for the Keystore to seal |
//! | `nativeListPasskeys` | yes | JSON | the passkeys that may answer a get request |
//! | `nativeCreatePasskey` | yes | JSON | create, store and answer a registration |
//! | `nativeGetAssertion` | yes | JSON | sign an assertion with the chosen passkey |
//! | `nativeListLogins` | yes | JSON | the logins that may be offered to a page or app |
//! | `nativeRevealLogin` | yes | JSON | the one secret read: a login's username and password |
//! | `nativeSaveLogin` | yes | JSON | save a new login |
//! | `nativeFillItems` | yes | JSON | the cards and addresses a chooser may offer, no secret |
//! | `nativeCardFill` | yes | JSON | one card's number and security code, for the verified person |
//! | `nativeAddressFill` | yes | JSON | one address of an item |
//!
//! JSON methods return the provider's envelope (`{"ok":true,...}` or `{"ok":false,"error":...,"detail":...}`) or `null`
//! when the native side itself failed (a JNI error or a panic), which the Kotlin side treats as a refusal. None throws.
//! `nativeEnrol` returns the root key bytes, or `null` for any refusal.
//!
//! The app's files directory comes from `rightkit_android::handle()`, set by `RightKit.init` in `Application.onCreate`;
//! before that every call that needs it answers `not_initialised` (or `null` for `nativeEnrol`).
//!
//! Secrets and zeroing. The root key and the Secret Key arrive as Java values and are copied into zeroizing Rust buffers
//! that are wiped when the call returns. The Java `byte[]` for the root key is the Kotlin side's to wipe; the returned
//! `byte[]` from `nativeEnrol` is the Kotlin side's to seal and then wipe. A Java `String` (a password, a revealed password
//! or a card number) cannot be wiped at all.

use std::path::PathBuf;

use jni::objects::{JByteArray, JClass, JObject, JString};
use jni::sys::jint;
use jni::{Env, EnvUnowned, Outcome};
use rightkit_vault_provider::{ops, Failure};
use serde_json::Value;
use zeroize::Zeroizing;

use crate::layout::layout;

/// Re-exported so the linker keeps the bridge's init symbol in this one library: the app loads only
/// `librightpass_android_ffi.so`, and `RightKit.init(..., libraryName = "rightpass_android_ffi")` must find
/// `RightKitNative.nativeInit` in it. UNVERIFIED on a device build (rightkit-android's README says the same).
pub use rightkit_android::jni_entry::Java_com_orthiclabs_rightkit_android_RightKitNative_nativeInit;

/// The ABI version `nativeAbiVersion` answers. The Kotlin side refuses to run against another value.
const ABI_VERSION: jint = 2;

fn bad_argument() -> Failure {
    Failure::malformed("argument")
}

fn not_initialised() -> Failure {
    Failure::new("not_initialised", "RightKit.init has not run")
}

/// The vault file under the app's files directory.
fn vault_path() -> Result<PathBuf, Failure> {
    let handle = rightkit_android::handle().map_err(|_| not_initialised())?;
    let files_dir = PathBuf::from(handle.paths().files_dir.clone());
    Ok(layout().vault_path(&files_dir))
}

fn string_of(env: &Env<'_>, value: &JString<'_>) -> Result<String, Failure> {
    value.try_to_string(env).map_err(|_| bad_argument())
}

fn key_of(env: &Env<'_>, value: &JByteArray<'_>) -> Result<Zeroizing<Vec<u8>>, Failure> {
    env.convert_byte_array(value)
        .map(Zeroizing::new)
        .map_err(|_| bad_argument())
}

/// Runs `work` in the native method's frame and returns its JSON as a Java string, or null when the native side failed.
fn answer<'local>(
    env: &mut EnvUnowned<'local>,
    work: impl FnOnce(&mut Env<'local>) -> Result<Value, Failure>,
) -> JObject<'local> {
    let outcome = env
        .with_env(|env| -> jni::errors::Result<JObject<'local>> {
            let text = ops::envelope(work(&mut *env));
            Ok(JObject::from(env.new_string(text)?))
        })
        .into_outcome();
    match outcome {
        Outcome::Ok(object) => object,
        Outcome::Err(_) | Outcome::Panic(_) => JObject::null(),
    }
}

/// Runs `work` in the native method's frame and returns its envelope as a Java string, built in a buffer that zeroes itself,
/// so this crate keeps no copy of a secret. The copy `jni` makes to build the Java string, and that string, cannot be wiped; the Kotlin side must not keep it.
fn answer_secret<'local>(
    env: &mut EnvUnowned<'local>,
    work: impl FnOnce(&mut Env<'local>) -> Result<Zeroizing<Vec<u8>>, Failure>,
) -> JObject<'local> {
    let outcome = env
        .with_env(|env| -> jni::errors::Result<JObject<'local>> {
            let reply = ops::envelope_secret(work(&mut *env));
            match std::str::from_utf8(reply.as_slice()) {
                Ok(text) => Ok(JObject::from(env.new_string(text)?)),
                Err(_) => Ok(JObject::null()),
            }
        })
        .into_outcome();
    match outcome {
        Outcome::Ok(object) => object,
        Outcome::Err(_) | Outcome::Panic(_) => JObject::null(),
    }
}

/// Runs `work` in the native method's frame and returns its bytes as a Java byte array, or null for any refusal.
fn answer_bytes<'local>(
    env: &mut EnvUnowned<'local>,
    work: impl FnOnce(&mut Env<'local>) -> Result<Zeroizing<Vec<u8>>, Failure>,
) -> JByteArray<'local> {
    let outcome = env
        .with_env(|env| -> jni::errors::Result<JByteArray<'local>> {
            match work(&mut *env) {
                Ok(bytes) => env.byte_array_from_slice(bytes.as_slice()),
                Err(_) => Ok(JByteArray::null()),
            }
        })
        .into_outcome();
    match outcome {
        Outcome::Ok(array) => array,
        Outcome::Err(_) | Outcome::Panic(_) => JByteArray::null(),
    }
}

/// `fun nativeAbiVersion(): Int`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeAbiVersion<
    'local,
>(
    _env: EnvUnowned<'local>,
    _class: JClass<'local>,
) -> jint {
    ABI_VERSION
}

/// `fun nativeRelyingParty(purpose: Int, requestJson: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeRelyingParty<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    purpose: jint,
    request_json: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let request = string_of(env, &request_json)?;
        ops::relying_party(purpose, &request)
    })
}

/// `fun nativeDecideAppBinding(assetLinksJson: String, packageName: String, certSha256Hex: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeDecideAppBinding<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    asset_links_json: JString<'local>,
    package_name: JString<'local>,
    cert_sha256_hex: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let links = string_of(env, &asset_links_json)?;
        let package = string_of(env, &package_name)?;
        let cert = string_of(env, &cert_sha256_hex)?;
        ops::decide_app_binding(&links, &package, &cert)
    })
}

/// `fun nativeGenerate(optionsJson: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeGenerate<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    options_json: JString<'local>,
) -> JObject<'local> {
    answer_secret(&mut env, |env| {
        let options = string_of(env, &options_json)?;
        ops::generate(&options)
    })
}

/// `fun nativeEnrol(password: String, secretKey: String): ByteArray?`
///
/// The Account Root Key, once, as 32 bytes, or `null` for any refusal. The Kotlin side seals it under the Keystore key and
/// then wipes the array.
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeEnrol<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    password: JString<'local>,
    secret_key: JString<'local>,
) -> JByteArray<'local> {
    answer_bytes(&mut env, |env| {
        let password = Zeroizing::new(string_of(env, &password)?);
        let secret = Zeroizing::new(string_of(env, &secret_key)?);
        ops::enrol(&vault_path()?, &password, &secret)
    })
}

/// `fun nativeListPasskeys(rootKey: ByteArray, callerJson: String, requestJson: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeListPasskeys<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    caller_json: JString<'local>,
    request_json: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let caller = string_of(env, &caller_json)?;
        let request = string_of(env, &request_json)?;
        ops::list_passkeys(&vault_path()?, &layout(), &key, &caller, &request)
    })
}

/// `fun nativeCreatePasskey(rootKey: ByteArray, callerJson: String, requestJson: String, userProof: Int): String?`
///
/// `userProof` must be 1: the person was verified for this very request. Any other value creates nothing.
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeCreatePasskey<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    caller_json: JString<'local>,
    request_json: JString<'local>,
    user_proof: jint,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let caller = string_of(env, &caller_json)?;
        let request = string_of(env, &request_json)?;
        ops::create_passkey(
            &vault_path()?,
            &layout(),
            &key,
            &caller,
            &request,
            user_proof == 1,
        )
    })
}

/// `fun nativeGetAssertion(rootKey: ByteArray, callerJson: String, requestJson: String, credentialId: String,
/// userProof: Int): String?`
///
/// `userProof` must be 1: the person was verified for this very request. Any other value signs nothing.
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeGetAssertion<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    caller_json: JString<'local>,
    request_json: JString<'local>,
    credential_id: JString<'local>,
    user_proof: jint,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let caller = string_of(env, &caller_json)?;
        let request = string_of(env, &request_json)?;
        let credential = string_of(env, &credential_id)?;
        ops::get_assertion(
            &vault_path()?,
            &layout(),
            &key,
            &caller,
            &request,
            &credential,
            user_proof == 1,
        )
    })
}

/// `fun nativeListLogins(rootKey: ByteArray, targetJson: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeListLogins<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    target_json: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let target = string_of(env, &target_json)?;
        ops::list_logins(&vault_path()?, &layout(), &key, &target)
    })
}

/// `fun nativeRevealLogin(rootKey: ByteArray, itemId: String, targetJson: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeRevealLogin<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    item_id: JString<'local>,
    target_json: JString<'local>,
) -> JObject<'local> {
    answer_secret(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let item = string_of(env, &item_id)?;
        let target = string_of(env, &target_json)?;
        ops::reveal_login(&vault_path()?, &layout(), &key, &item, &target)
    })
}

/// `fun nativeSaveLogin(rootKey: ByteArray, targetJson: String, title: String, username: String, password: String):
/// String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeSaveLogin<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    target_json: JString<'local>,
    title: JString<'local>,
    username: JString<'local>,
    password: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let target = string_of(env, &target_json)?;
        let title = string_of(env, &title)?;
        let username = string_of(env, &username)?;
        let password = Zeroizing::new(string_of(env, &password)?);
        ops::save_login(
            &vault_path()?,
            &layout(),
            &key,
            &target,
            &title,
            &username,
            &password,
        )
    })
}

/// `fun nativeFillItems(rootKey: ByteArray): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeFillItems<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        ops::fill_items(&vault_path()?, &layout(), &key)
    })
}

/// `fun nativeCardFill(rootKey: ByteArray, recordId: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeCardFill<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    record_id: JString<'local>,
) -> JObject<'local> {
    answer_secret(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let record = string_of(env, &record_id)?;
        ops::card_fill(&vault_path()?, &layout(), &key, &record)
    })
}

/// `fun nativeAddressFill(rootKey: ByteArray, recordId: String, addressId: String): String?`
#[no_mangle]
pub extern "system" fn Java_com_orthiclabs_rightpass_android_NativeVault_nativeAddressFill<
    'local,
>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    root_key: JByteArray<'local>,
    record_id: JString<'local>,
    address_id: JString<'local>,
) -> JObject<'local> {
    answer(&mut env, |env| {
        let key = key_of(env, &root_key)?;
        let record = string_of(env, &record_id)?;
        let address = string_of(env, &address_id)?;
        ops::address_fill(&vault_path()?, &layout(), &key, &record, &address)
    })
}
