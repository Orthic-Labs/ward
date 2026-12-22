// RightPass Apple credential provider and app: the C ABI of librightpass_apple_ffi.a (crate rightpass-apple-ffi).
//
// Written by hand to match crates/apple-ffi/src/ffi.rs. A change in either file is a change in both, and
// RPA_ABI_VERSION moves with it; the Swift side checks rpa_abi_version() before it calls anything else.
//
// Rules:
//  * Every function returns a status code (0 is success). On a non-zero code the output is empty
//    (RpaBuffer {NULL, 0}, *out_vault == NULL).
//  * Rust allocates every output buffer; return it with rpa_buffer_free, which zeroes it first.
//  * Text is NUL-terminated UTF-8. Nothing passed in is kept after the call returns.
//  * A vault handle is used by one thread at a time. The handle never writes the vault file. An open handle holds the
//    process's claim on the vault until rpa_vault_close. On another thread, rpa_vault_open, rpa_save_login and
//    rpa_passkey_create wait for that close. On the thread that holds the handle they answer RPA_LOCKED at once.
//  * The root key is copied and zeroed inside each call. The caller zeroes its own copy.
//  * Replies that carry a password or a card number are zeroed by rpa_buffer_free. Copies the caller makes of them
//    (a Swift String, an NSLog line) are not.

#ifndef RIGHTPASS_APPLE_H
#define RIGHTPASS_APPLE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Version 2 added enrolment, the card and address fills, save, passkey creation and password generation.
#define RPA_ABI_VERSION 2

// Status codes. Never renumbered or reused (crates/apple-ffi/src/ffi.rs maps the provider's Status).
enum {
    RPA_OK = 0,
    RPA_INVALID_ARGUMENT = 1,
    RPA_NOT_FOUND = 2,              // no vault file at the path
    RPA_UNLOCK_FAILED = 3,          // the root key, password or Secret Key does not open this vault
    RPA_LOCKED = 4,                 // this thread already holds an open vault handle
    RPA_VAULT_FORMAT = 5,           // not a vault this build reads, or a record failed authentication
    RPA_NO_RECORD = 6,              // no such login, card or address, or it holds no password
    RPA_ORIGIN_MISMATCH = 7,        // the saved origins do not include the requested service exactly
    RPA_USER_MISMATCH = 8,          // the user name is not the one the identity named
    RPA_NO_CREDENTIAL = 9,          // no passkey with that credential id for that relying party
    RPA_DENIED = 10,                // the passkey core or the caller refused (origin, relying party, verification)
    RPA_COUNTER_NOT_PERSISTABLE = 11, // device-bound passkey: the new counter cannot be stored read-only
    RPA_NOT_VERIFIED = 12,          // no proof the person was verified for this request
    RPA_INTERNAL = 99
};

// An opaque vault handle.
typedef struct RpaVault RpaVault;

// A buffer Rust allocated. Return it with rpa_buffer_free.
typedef struct RpaBuffer {
    uint8_t *data;
    size_t len;
} RpaBuffer;

// What a passkey assertion is asked for.
typedef struct RpaAssertRequest {
    const char *rp_id;                  // NUL-terminated UTF-8
    const uint8_t *client_data_hash;    // 32 bytes
    size_t client_data_hash_len;
    const uint8_t *credential_id;       // the passkey the system chose
    size_t credential_id_len;
    uint8_t user_verified;              // must be 1: the person was verified for this very request
} RpaAssertRequest;

// The ABI version. Compare it with RPA_ABI_VERSION before any other call.
int32_t rpa_abi_version(void);

// Opens the sealed vault file at `path` and unlocks it with the 32-byte Account Root Key the host unwrapped.
// RPA_LOCKED when this thread already holds an open handle (another thread waits for its close).
int32_t rpa_vault_open(const char *path, const uint8_t *root_key, size_t root_key_len, RpaVault **out_vault);

// Closes a handle and drops its keys. NULL is ignored.
void rpa_vault_close(RpaVault *vault);

// The AutoFill identities as JSON {version, passwords:[...], passkeys:[...]}. Never a password or a private key.
int32_t rpa_vault_identities(const RpaVault *vault, RpaBuffer *out);

// One password as JSON {"user","password"}, only when the item is a login saved for exactly `service_url` and, if
// `expected_user` is not NULL, for that user. The buffer holds the password.
int32_t rpa_password_fill(const RpaVault *vault, const char *record_id, const char *service_url,
                          const char *expected_user, RpaBuffer *out);

// One passkey assertion as JSON {"credential_id","authenticator_data","signature","user_handle"} (base64url, no padding).
int32_t rpa_passkey_assert(const RpaVault *vault, const RpaAssertRequest *request, RpaBuffer *out);

// Enrols this device: opens the vault file at `path` with the password and the printed Secret Key and writes the
// 32-byte Account Root Key to out_root_key, once. Seal it under the platform key, then rpa_buffer_free it. Writes nothing.
int32_t rpa_vault_enrol(const char *path, const char *password, const char *secret_key, RpaBuffer *out_root_key);

// The cards and addresses a chooser may offer, as JSON {cards:[{record_id,title,cardholder,last_four}],
// addresses:[{record_id,title,address_id,lines}]}. No card number and no security code.
int32_t rpa_vault_fill_items(const RpaVault *vault, RpaBuffer *out);

// One card's fill values as JSON {cardholder, number, expiry, cvc}; cvc is null when the card has none. The person
// must have been verified. The buffer holds the card number.
int32_t rpa_card_fill(const RpaVault *vault, const char *record_id, RpaBuffer *out);

// One address of an item as JSON {lines, line1, line2, city, region, postal_code, country}.
int32_t rpa_address_fill(const RpaVault *vault, const char *record_id, const char *address_id, RpaBuffer *out);

// Saves a new login for the target at `path` (never an overwrite) and writes {"id"} to out. target_json is the
// platform's facts about the caller. The person must have been shown what is saved and verified.
int32_t rpa_save_login(const char *path, const uint8_t *root_key, size_t root_key_len, const char *target_json,
                       const char *title, const char *username, const char *password, RpaBuffer *out);

// Creates and stores a passkey in the vault at `path` and writes {"response_json"}: the registration response.
// user_verified must be 1; any other value creates nothing. RPA_LOCKED when this thread holds an open handle.
int32_t rpa_passkey_create(const char *path, const uint8_t *root_key, size_t root_key_len, const char *caller_json,
                           const char *request_json, uint8_t user_verified, RpaBuffer *out);

// A generated password as JSON {"password"} from options JSON (length, lower, upper, digits, symbols, exclude,
// allowed_symbols, avoid_ambiguous, min_lower, min_upper, min_digits, min_symbols; every member optional).
int32_t rpa_generate_password(const char *options_json, RpaBuffer *out);

// Zeroes and frees a buffer Rust returned, and sets it back to empty. NULL is ignored.
void rpa_buffer_free(RpaBuffer *buffer);

#ifdef __cplusplus
}
#endif

#endif
