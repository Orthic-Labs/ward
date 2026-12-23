import CRightPassApple
import Foundation
import RightKitVaultProvider
import RightPassProviderCore

// The host app's writes to the vault copy: save a login, create a passkey, and generate a password. The app is the one
// writer of the vault (apple/README.md), so these run in the app and never in the extension. Each write takes the root key
// from the store after a fresh verification of the person, and the C ABI opens and closes the vault inside the call. None of
// these methods holds an open vault handle, so none can answer RPA_LOCKED to its own thread.

/// An origin the platform itself vouched for: a passkey request names the page it came from, or a privileged browser reports
/// it. The host app must not build one from text the person typed, or a login could be saved for a site the person never saw.
public struct PlatformVerifiedOrigin: Equatable, Sendable {
    /// `https://host` or `https://host:port`, lower-case.
    public let origin: String

    /// nil when `reported` is not an https origin with a host.
    public init?(platformReported reported: String) {
        guard let origin = ServiceOrigin.normalize(reported) else { return nil }
        self.origin = origin
    }
}

/// A login to save. The password is a Swift String: it cannot be wiped here, so the caller keeps no copy after the save.
public struct NewLogin: Equatable, Sendable {
    public let origin: PlatformVerifiedOrigin
    public let title: String
    public let username: String
    public let password: String

    public init(origin: PlatformVerifiedOrigin, title: String, username: String, password: String) {
        self.origin = origin
        self.title = title
        self.username = username
        self.password = password
    }
}

public struct VaultWriter: Sendable {
    private let vaultURL: URL
    private let rootKeys: RootKeyStore

    public init(vaultURL: URL, rootKeys: RootKeyStore) {
        self.vaultURL = vaultURL
        self.rootKeys = rootKeys
    }

    /// Saves a new login for the platform-verified origin, never over an existing one, and returns its record id.
    public func saveLogin(_ login: NewLogin) async throws -> String {
        try VaultCopyFFI.checkABI()
        try Self.refuseNUL(login.title, login.username, login.password)
        let target = try Self.encode(SaveTarget(webOrigin: login.origin.origin, originFrameworkVerified: true))
        var key = try await releaseKey(reason: "Save this login")
        defer { key.resetBytes(in: 0..<key.count) }
        var out = RpaBuffer(data: nil, len: 0)
        let status: Int32 = vaultURL.path.withCString { path in
            key.withUnsafeBytes { raw in
                target.withCString { targetJSON in
                    login.title.withCString { title in
                        login.username.withCString { username in
                            login.password.withCString { password in
                                rpa_save_login(path, raw.baseAddress?.assumingMemoryBound(to: UInt8.self), raw.count,
                                               targetJSON, title, username, password, &out)
                            }
                        }
                    }
                }
            }
        }
        var json = VaultCopyFFI.take(&out)
        defer { json.resetBytes(in: 0..<json.count) }
        return try VaultCopyFFI.decode(SavedAnswer.self, status: status, json: json).id
    }

    /// Creates a passkey in the vault and returns the registration the system needs. `verifiedOrigin` is the page the
    /// request came from, as the platform reported it. The person is verified by the root-key read before the create.
    public func createPasskey(_ request: PasskeyRegistrationRequest,
                              verifiedOrigin: PlatformVerifiedOrigin) async throws -> PasskeyRegistration {
        try VaultCopyFFI.checkABI()
        guard !request.rpID.isEmpty, request.clientDataHash.count == 32,
              request.supportedAlgorithms.isEmpty || request.supportedAlgorithms.contains(-7)
        else { throw ProviderError.refused("malformed passkey request") }
        try Self.refuseNUL(request.rpID, request.userName)
        // The system's client data hash is what the credential signs over; the privileged-origin path takes it as given.
        let caller = try Self.encode(CallerFacts(privilegedOrigin: verifiedOrigin.origin,
                                                 clientDataHash: Base64URL.encode(request.clientDataHash)))
        // The privileged path does not build client data, so the challenge is not signed over. It is random anyway.
        let challenge = Data((0..<32).map { _ in UInt8.random(in: UInt8.min...UInt8.max) })
        let creation = try Self.encode(CreationOptions(request: request, challenge: Base64URL.encode(challenge)))
        var key = try await releaseKey(reason: "Create a passkey for \(request.rpID)")
        defer { key.resetBytes(in: 0..<key.count) }
        var out = RpaBuffer(data: nil, len: 0)
        let status: Int32 = vaultURL.path.withCString { path in
            key.withUnsafeBytes { raw in
                caller.withCString { callerJSON in
                    creation.withCString { creationJSON in
                        rpa_passkey_create(path, raw.baseAddress?.assumingMemoryBound(to: UInt8.self), raw.count,
                                           callerJSON, creationJSON, 1, &out)
                    }
                }
            }
        }
        var json = VaultCopyFFI.take(&out)
        defer { json.resetBytes(in: 0..<json.count) }
        let created = try VaultCopyFFI.decode(CreatedAnswer.self, status: status, json: json)
        guard let response = try? JSONDecoder().decode(RegistrationResponse.self, from: Data(created.responseJSON.utf8)),
              let credentialID = Base64URL.decode(response.id),
              let attestation = Base64URL.decode(response.response.attestationObject)
        else { throw ProviderError.refused("the vault's answer is not understood") }
        return PasskeyRegistration(credentialID: credentialID, attestationObject: attestation)
    }

    /// A generated password from the core's generator. Nothing is stored. The returned String cannot be wiped; keep it no
    /// longer than the form that shows it.
    public static func generatePassword(_ options: PasswordGenerationOptions) throws -> String {
        try VaultCopyFFI.checkABI()
        let text = try encode(options)
        var out = RpaBuffer(data: nil, len: 0)
        let status: Int32 = text.withCString { rpa_generate_password($0, &out) }
        var json = VaultCopyFFI.take(&out)
        defer { json.resetBytes(in: 0..<json.count) }
        return try VaultCopyFFI.decode(GeneratedAnswer.self, status: status, json: json).password
    }

    /// A fresh verification of the person, then the root key. The caller zeroes the copy it gets.
    private func releaseKey(reason: String) async throws -> Data {
        guard FileManager.default.fileExists(atPath: vaultURL.path), rootKeys.exists() else {
            throw ProviderError.needsApp(.notEnrolled)
        }
        return try await rootKeys.read(reason: reason)
    }

    private static func encode<T: Encodable>(_ value: T) throws -> String {
        guard let data = try? JSONEncoder().encode(value), let text = String(data: data, encoding: .utf8) else {
            throw ProviderError.failed("request is not JSON")
        }
        return text
    }

    /// A C string cannot carry a NUL: a field that holds one would be cut short, so it is refused instead.
    private static func refuseNUL(_ fields: String...) throws {
        guard !fields.contains(where: { $0.utf8.contains(0) }) else {
            throw ProviderError.failed("a field holds a NUL byte")
        }
    }
}

// The JSON the ABI reads and writes. Field names follow the Rust side (rightkit-vault-provider), not Swift style.

private struct SaveTarget: Encodable {
    let webOrigin: String
    /// The platform's claim that the origin is verified. Only a `PlatformVerifiedOrigin` may reach here.
    let originFrameworkVerified: Bool

    enum CodingKeys: String, CodingKey {
        case webOrigin = "web_origin"
        case originFrameworkVerified = "origin_framework_verified"
    }
}

private struct CallerFacts: Encodable {
    let privilegedOrigin: String
    let clientDataHash: String

    enum CodingKeys: String, CodingKey {
        case privilegedOrigin = "privileged_origin"
        case clientDataHash = "client_data_hash"
    }
}

/// The WebAuthn creation options the core reads (`PublicKeyCredentialCreationOptions`, the members it uses).
private struct CreationOptions: Encodable {
    struct RelyingParty: Encodable {
        let id: String
        let name: String
    }

    struct User: Encodable {
        let id: String
        let name: String
        let displayName: String
    }

    struct Parameter: Encodable {
        let type: String
        let alg: Int
    }

    let challenge: String
    let rp: RelyingParty
    let user: User
    let pubKeyCredParams: [Parameter]

    init(request: PasskeyRegistrationRequest, challenge: String) {
        self.challenge = challenge
        self.rp = RelyingParty(id: request.rpID, name: request.rpID)
        self.user = User(id: Base64URL.encode(request.userHandle), name: request.userName,
                         displayName: request.userName)
        // ES256 is the one algorithm the core makes.
        self.pubKeyCredParams = [Parameter(type: "public-key", alg: -7)]
    }
}

private struct SavedAnswer: Decodable {
    let id: String
}

private struct CreatedAnswer: Decodable {
    let responseJSON: String

    enum CodingKeys: String, CodingKey {
        case responseJSON = "response_json"
    }
}

/// The registration response, as far as the system needs it: the credential id and the attestation object.
private struct RegistrationResponse: Decodable {
    struct Attestation: Decodable {
        let attestationObject: String
    }

    let id: String
    let response: Attestation
}

private struct GeneratedAnswer: Decodable {
    let password: String
}
