import CRightPassApple
import Foundation
import RightKitVaultProvider
import RightPassProviderCore

// This app's side of the vault copy: the C ABI of crates/apple-ffi (rightkit-password-vault and rightkit-passkeys linked
// as a static library) behind RightKitVaultProvider's `VaultCopyLibrary`. The sequence around the calls (refusals,
// verification, open, close, zeroing) and the parsing are RightKit's `VaultCopyBackend` and `VaultWriter`.

/// The C ABI as RightKit reads it. A failed status zeroes the answer and throws its mapped error.
public struct VaultCopyFFI: VaultCopyLibrary {
    public init() {}

    /// Refuses to run against a library built for another ABI.
    public func checkABI() throws {
        guard rpa_abi_version() == Int32(RPA_ABI_VERSION) else { throw ProviderError.failed("vault library version") }
    }

    public func open(path: String, key: Data) throws -> OpaquePointer {
        var handle: OpaquePointer?
        let status: Int32 = key.withUnsafeBytes { raw in
            let base = raw.bindMemory(to: UInt8.self).baseAddress
            return path.withCString { rpa_vault_open($0, base, raw.count, &handle) }
        }
        guard status == 0, let handle else { throw VaultCopyStatus.providerError(status) }
        return handle
    }

    public func close(_ vault: OpaquePointer) {
        rpa_vault_close(vault)
    }

    /// Runs one call that fills a buffer, copies it out and has Rust zero and free it.
    private func answer(_ call: (inout RpaBuffer) -> Int32) throws -> Data {
        var out = RpaBuffer(data: nil, len: 0)
        let status = call(&out)
        defer { rpa_buffer_free(&out) }
        guard status == 0 else { throw VaultCopyStatus.providerError(status) }
        guard let bytes = out.data, out.len > 0 else { return Data() }
        return Data(bytes: bytes, count: out.len)
    }

    public func identities(_ vault: OpaquePointer) throws -> Data {
        try answer { rpa_vault_identities(vault, &$0) }
    }

    public func passwordFill(_ vault: OpaquePointer, recordID: String, serviceURL: String,
                             expectedUser: String?) throws -> Data {
        try answer { out in
            recordID.withCString { record in
                serviceURL.withCString { service in
                    if let user = expectedUser {
                        return user.withCString { rpa_password_fill(vault, record, service, $0, &out) }
                    }
                    return rpa_password_fill(vault, record, service, nil, &out)
                }
            }
        }
    }

    public func passkeyAssert(_ vault: OpaquePointer, rpID: String, clientDataHash: Data, credentialID: Data,
                              userVerified: Bool) throws -> Data {
        try answer { out in
            rpID.withCString { rp in
                clientDataHash.withUnsafeBytes { hash in
                    credentialID.withUnsafeBytes { credential in
                        var asked = RpaAssertRequest(
                            rp_id: rp,
                            client_data_hash: hash.bindMemory(to: UInt8.self).baseAddress,
                            client_data_hash_len: hash.count,
                            credential_id: credential.bindMemory(to: UInt8.self).baseAddress,
                            credential_id_len: credential.count,
                            user_verified: userVerified ? 1 : 0
                        )
                        return rpa_passkey_assert(vault, &asked, &out)
                    }
                }
            }
        }
    }

    public func saveLogin(path: String, key: Data, targetJSON: String, title: String, username: String,
                          password: String) throws -> Data {
        try answer { out in
            path.withCString { path in
                key.withUnsafeBytes { raw in
                    targetJSON.withCString { target in
                        title.withCString { title in
                            username.withCString { username in
                                password.withCString { password in
                                    rpa_save_login(path, raw.baseAddress?.assumingMemoryBound(to: UInt8.self), raw.count,
                                                   target, title, username, password, &out)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    public func createPasskey(path: String, key: Data, callerJSON: String, creationJSON: String,
                              userVerified: Bool) throws -> Data {
        try answer { out in
            path.withCString { path in
                key.withUnsafeBytes { raw in
                    callerJSON.withCString { caller in
                        creationJSON.withCString { creation in
                            rpa_passkey_create(path, raw.baseAddress?.assumingMemoryBound(to: UInt8.self), raw.count,
                                               caller, creation, userVerified ? 1 : 0, &out)
                        }
                    }
                }
            }
        }
    }

    /// A generated password from the core's generator. Nothing is stored. The returned String cannot be wiped; keep it no
    /// longer than the form that shows it.
    public func generatePassword(_ options: PasswordGenerationOptions) throws -> String {
        try checkABI()
        guard let data = try? JSONEncoder().encode(options), let text = String(data: data, encoding: .utf8) else {
            throw ProviderError.failed("request is not JSON")
        }
        struct Answer: Decodable { let password: String }
        return try VaultCopyAnswer.decode(Answer.self) {
            try answer { out in text.withCString { rpa_generate_password($0, &out) } }
        }.password
    }

    // The reads of this app's own item kinds, used through `VaultCopyBackend.withVault`.

    func fillItems(_ vault: OpaquePointer) throws -> Data {
        try answer { rpa_vault_fill_items(vault, &$0) }
    }

    func cardFill(_ vault: OpaquePointer, recordID: String) throws -> Data {
        try answer { out in recordID.withCString { rpa_card_fill(vault, $0, &out) } }
    }

    func addressFill(_ vault: OpaquePointer, recordID: String, addressID: String) throws -> Data {
        try answer { out in
            recordID.withCString { record in
                addressID.withCString { address in rpa_address_fill(vault, record, address, &out) }
            }
        }
    }
}

/// This app's wording for the verification prompts.
public extension VaultCopyReasons {
    static let rightPass = VaultCopyReasons(
        fillPassword: "Fill your password",
        chooseLogin: "Choose a login to fill",
        saveLogin: "Save this login",
        signIn: { "Sign in with a passkey for \($0)" },
        createPasskey: { "Create a passkey for \($0)" }
    )
}

public extension VaultCopyBackend where Library == VaultCopyFFI {
    /// The cards and addresses a chooser may offer. The vault is opened after the person is verified, as for any read.
    func fillItems() async throws -> FillItems {
        try await withVault(reason: "Choose a card or address to fill") { vault in
            try VaultCopyAnswer.decode(FillItems.self) { try library.fillItems(vault) }
        }
    }

    /// One card's fill values. Reading the root key is the person's verification for this request.
    func cardFill(recordID: String) async throws -> CardFill {
        try await withVault(reason: "Fill a card") { vault in
            try VaultCopyAnswer.decode(CardFill.self) { try library.cardFill(vault, recordID: recordID) }
        }
    }

    /// One address of an item. No secret.
    func addressFill(recordID: String, addressID: String) async throws -> AddressFill {
        try await withVault(reason: "Fill an address") { vault in
            try VaultCopyAnswer.decode(AddressFill.self) {
                try library.addressFill(vault, recordID: recordID, addressID: addressID)
            }
        }
    }
}
