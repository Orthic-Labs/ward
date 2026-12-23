import CRightPassApple
import Foundation
import RightKitVaultProvider
import RightPassProviderCore

// The vault-copy path: the extension opens the sealed vault file in the App Group container with the root key, through
// the C ABI of crates/apple-ffi (rightkit-password-vault and rightkit-passkeys linked as a static library). It works cold,
// with no engine. Every call opens the vault, does one thing and closes it: nothing stays resident in an extension that has
// a small memory limit, and no key outlives the request that verified the person.

enum VaultCopyFFI {
    /// Refuses to run against a library built for another ABI.
    static func checkABI() throws {
        guard rpa_abi_version() == Int32(RPA_ABI_VERSION) else { throw ProviderError.failed("vault library version") }
    }

    static func open(path: String, key: Data) throws -> OpaquePointer {
        var handle: OpaquePointer?
        let status: Int32 = key.withUnsafeBytes { raw in
            let base = raw.bindMemory(to: UInt8.self).baseAddress
            return path.withCString { rpa_vault_open($0, base, raw.count, &handle) }
        }
        guard status == 0, let handle else { throw VaultCopyStatus.providerError(status) }
        return handle
    }

    /// Copies a returned buffer out and has Rust zero and free it.
    static func take(_ buffer: inout RpaBuffer) -> Data {
        defer { rpa_buffer_free(&buffer) }
        guard let bytes = buffer.data, buffer.len > 0 else { return Data() }
        return Data(bytes: bytes, count: buffer.len)
    }

    /// Decodes an answer the ABI returned. A failed status throws its mapped error and nothing is decoded; an answer that
    /// does not decode is refused. The caller zeroes `json` afterwards.
    static func decode<T: Decodable>(_ type: T.Type, status: Int32, json: Data) throws -> T {
        guard status == 0 else { throw VaultCopyStatus.providerError(status) }
        guard let value = try? JSONDecoder().decode(T.self, from: json) else {
            throw ProviderError.refused("the vault's answer is not understood")
        }
        return value
    }

    static func identities(_ handle: OpaquePointer) throws -> VaultIdentities {
        var out = RpaBuffer(data: nil, len: 0)
        let status = rpa_vault_identities(handle, &out)
        var json = take(&out)
        defer { json.resetBytes(in: 0..<json.count) }
        guard status == 0 else { throw VaultCopyStatus.providerError(status) }
        return try VaultIdentities.decode(json)
    }
}

/// The identities of the vault copy for the host app's sync, given a key the app already holds (it just unlocked the vault).
/// No biometric prompt here: the host chooses when to call it. It cannot sign or fill; only the backend below can.
public struct VaultCopyIdentitySource: IdentitySource {
    private let vaultURL: URL
    private let rootKey: @Sendable () async throws -> Data

    public init(vaultURL: URL, rootKey: @escaping @Sendable () async throws -> Data) {
        self.vaultURL = vaultURL
        self.rootKey = rootKey
    }

    public func identities() async throws -> [IdentityRecord] {
        try VaultCopyFFI.checkABI()
        guard FileManager.default.fileExists(atPath: vaultURL.path) else { throw ProviderError.needsApp(.notEnrolled) }
        var key = try await rootKey()
        defer { key.resetBytes(in: 0..<key.count) }
        let handle = try VaultCopyFFI.open(path: vaultURL.path, key: key)
        defer { rpa_vault_close(handle) }
        return IdentityRecord.records(from: try VaultCopyFFI.identities(handle))
    }
}

public struct VaultCopyBackend: CredentialBackend {
    private let vaultURL: URL
    private let rootKeys: RootKeyStore

    public init(vaultURL: URL, rootKeys: RootKeyStore) {
        self.vaultURL = vaultURL
        self.rootKeys = rootKeys
    }

    /// Opens the vault after the person was verified by the biometric read of the root key, runs `body`, and closes it.
    /// Nothing is prompted when there is nothing to open.
    private func withVault<T>(reason: String, _ body: (OpaquePointer) throws -> T) async throws -> T {
        try VaultCopyFFI.checkABI()
        guard FileManager.default.fileExists(atPath: vaultURL.path), rootKeys.exists() else {
            throw ProviderError.needsApp(.notEnrolled)
        }
        // The verification of the person for THIS request. `user_verified` below is only ever 1 on this path.
        var key = try await rootKeys.read(reason: reason)
        defer { key.resetBytes(in: 0..<key.count) }
        let handle = try VaultCopyFFI.open(path: vaultURL.path, key: key)
        defer { rpa_vault_close(handle) }
        return try body(handle)
    }

    public func fillPassword(_ request: PasswordFillRequest) async throws -> PasswordFill {
        try await withVault(reason: "Fill your password") { handle in
            var out = RpaBuffer(data: nil, len: 0)
            let status: Int32 = request.recordID.withCString { record in
                request.serviceURL.withCString { service in
                    if let user = request.expectedUser {
                        return user.withCString { rpa_password_fill(handle, record, service, $0, &out) }
                    }
                    return rpa_password_fill(handle, record, service, nil, &out)
                }
            }
            var json = VaultCopyFFI.take(&out)
            defer { json.resetBytes(in: 0..<json.count) }
            guard status == 0 else { throw VaultCopyStatus.providerError(status) }
            struct Answer: Decodable { let user: String; let password: String }
            guard let answer = try? JSONDecoder().decode(Answer.self, from: json) else {
                throw ProviderError.refused("the vault's answer is not understood")
            }
            return PasswordFill(user: answer.user, password: answer.password)
        }
    }

    public func assertPasskey(_ request: PasskeyAssertRequest) async throws -> PasskeyAssertion {
        try await withVault(reason: "Sign in with a passkey for \(request.rpID)") { handle in
            var out = RpaBuffer(data: nil, len: 0)
            let status: Int32 = request.rpID.withCString { rp in
                request.clientDataHash.withUnsafeBytes { hash in
                    request.credentialID.withUnsafeBytes { credential in
                        var asked = RpaAssertRequest(
                            rp_id: rp,
                            client_data_hash: hash.bindMemory(to: UInt8.self).baseAddress,
                            client_data_hash_len: hash.count,
                            credential_id: credential.bindMemory(to: UInt8.self).baseAddress,
                            credential_id_len: credential.count,
                            user_verified: 1
                        )
                        return rpa_passkey_assert(handle, &asked, &out)
                    }
                }
            }
            let json = VaultCopyFFI.take(&out)
            guard status == 0 else { throw VaultCopyStatus.providerError(status) }
            struct Answer: Decodable {
                let credential_id: String
                let authenticator_data: String
                let signature: String
                let user_handle: String
            }
            guard let answer = try? JSONDecoder().decode(Answer.self, from: json),
                  let id = Base64URL.decode(answer.credential_id),
                  let data = Base64URL.decode(answer.authenticator_data),
                  let signature = Base64URL.decode(answer.signature),
                  let handleBytes = Base64URL.decode(answer.user_handle)
            else { throw ProviderError.refused("the vault's answer is not understood") }
            return PasskeyAssertion(credentialID: id, authenticatorData: data, signature: signature, userHandle: handleBytes)
        }
    }

    public func registerPasskey(_ request: PasskeyRegistrationRequest) async throws -> PasskeyRegistration {
        // A new passkey is a write to the vault, and the vault has one writer. On iOS that is the app (it also syncs); a
        // second writer in the extension would lose updates to a stale copy. The app creates it with `VaultWriter`.
        // Handing the request from this extension to the app is not built yet, so the extension says so.
        throw ProviderError.needsApp(.registrationOnThisPath)
    }

    /// The cards and addresses a chooser may offer. The vault is opened after the person is verified, as for any read.
    public func fillItems() async throws -> FillItems {
        try await withVault(reason: "Choose a card or address to fill") { (handle: OpaquePointer) throws -> FillItems in
            var out = RpaBuffer(data: nil, len: 0)
            let status = rpa_vault_fill_items(handle, &out)
            var json = VaultCopyFFI.take(&out)
            defer { json.resetBytes(in: 0..<json.count) }
            return try VaultCopyFFI.decode(FillItems.self, status: status, json: json)
        }
    }

    /// One card's fill values. Reading the root key is the person's verification for this request.
    public func cardFill(recordID: String) async throws -> CardFill {
        try await withVault(reason: "Fill a card") { (handle: OpaquePointer) throws -> CardFill in
            var out = RpaBuffer(data: nil, len: 0)
            let status: Int32 = recordID.withCString { record in
                rpa_card_fill(handle, record, &out)
            }
            var json = VaultCopyFFI.take(&out)
            defer { json.resetBytes(in: 0..<json.count) }
            return try VaultCopyFFI.decode(CardFill.self, status: status, json: json)
        }
    }

    /// One address of an item. No secret.
    public func addressFill(recordID: String, addressID: String) async throws -> AddressFill {
        try await withVault(reason: "Fill an address") { (handle: OpaquePointer) throws -> AddressFill in
            var out = RpaBuffer(data: nil, len: 0)
            let status: Int32 = recordID.withCString { record in
                addressID.withCString { address in
                    rpa_address_fill(handle, record, address, &out)
                }
            }
            var json = VaultCopyFFI.take(&out)
            defer { json.resetBytes(in: 0..<json.count) }
            return try VaultCopyFFI.decode(AddressFill.self, status: status, json: json)
        }
    }

    public func passwordCandidates(forServiceURLs serviceURLs: [String]) async throws -> [PasswordIdentityRecord] {
        let wanted = Set(serviceURLs.compactMap(ServiceOrigin.normalize))
        guard !wanted.isEmpty else { return [] }
        return try await withVault(reason: "Choose a login to fill") { handle in
            // Display filter only. The vault compares the exact origin again when the chosen login is filled.
            try VaultCopyFFI.identities(handle).passwords.filter { login in
                login.origins.contains { wanted.contains($0) }
            }
        }
    }
}
