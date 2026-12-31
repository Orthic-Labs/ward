#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import Foundation
import Observation
import RightKitCredentials
import RightKitVaultProvider
import RightKitVaultProviderFFI
import WardProviderCore

/// Ward's Apple app-level identity constants (Rule 2.1: constants & wiring only).
public enum WardConstants {
    public static let productName = "Ward"
    public static let urlScheme = "ward"
    public static let unlockPrompt = "Unlock your Ward vault"
    public static let deviceKeyNamespace = "com.orthiclabs.ward.sync-device"
}

/// Thin composition root assembling RightKitVaultProvider view models and controllers
/// with Ward's constants (`ProviderConfiguration.ward`, `VaultCopyReasons.ward`, `VaultCopyFFI`, `VaultSyncFFI`).
/// Contains zero business logic (Rule 2.1).
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class WardVaultAssembly {
    public let configuration: ProviderConfiguration
    public let session: VaultSessionLockController
    public let items: VaultItemsModel<VaultCopyFFI>
    public let generator: VaultPasswordGeneratorViewModel<VaultCopyFFI>
    public let phoneSync: VaultPhoneSync
    public let account: VaultPhoneAccount
    /// The first screen opens at "set a new master password".
    var recoverNext = false
    /// A sign-out is running now; one that is only unfinished waits for the person.
    private(set) var signingOut = false

    /// The one way out of the account. `sendFirst` removes nothing unless the account has everything written here.
    func signOut(sendFirst: Bool) async throws {
        signingOut = true
        defer { signingOut = false }
        if sendFirst {
            try await phoneSync.sendThenForget()
        } else {
            try await phoneSync.forget()
        }
    }
    public init(configuration: ProviderConfiguration = .ward) {
        self.configuration = configuration
        let library = VaultCopyFFI()
        let deviceKeys = WardKeychainDeviceKeyPersistence(configuration: configuration)
        let vaultURL = configuration.vaultFileURL()
        let rootKeys: RootKeyStore = (try? RightKitRootKeyStore(configuration: configuration))
            ?? UnavailableRootKeyStore()
        let syncHost = try? ProviderSyncHost(
            configuration: configuration,
            rootKeys: rootKeys,
            minimumProtection: rootKeys.protection
        ) { url, keyReader in
            VaultCopyIdentitySource(library: library, vaultURL: url, rootKey: keyReader)
        }
        let session = VaultSessionLockController(
            vaultURL: vaultURL,
            rootKeys: rootKeys,
            syncHost: syncHost,
            enrolLibrary: library,
            mustLock: { VaultCopyFFI.mustLock(now: $0, lastActivity: $1, backgroundedAt: $2) }
        )
        self.phoneSync = VaultPhoneSync(library: library, vaultURL: vaultURL, session: session, deviceKeys: deviceKeys,
                                        shared: UserDefaults(suiteName: configuration.appGroupID))
        self.account = VaultPhoneAccount(library: library, vaultURL: vaultURL, phone: phoneSync)
        self.session = session
        self.items = VaultItemsModel(library: library, vaultURL: vaultURL, session: session)
        let generator = VaultPasswordGeneratorViewModel(library: library)
        self.generator = generator
        // A password made in one sitting is not there in the next, nor for the next account.
        session.registerOnLock { generator.clear() }
    }

}

/// This device's sync keys, for the AutoFill extension: it reads what the app stored, in their shared Keychain group.
public func wardDeviceKeys(_ configuration: ProviderConfiguration) -> any VaultDeviceKeyPersistence {
    WardKeychainDeviceKeyPersistence(configuration: configuration)
}

/// Thin Keychain persistence adapter for `VaultDeviceKeyPersistence` over `RightKitCredentials.SecretsStore`.
private struct WardKeychainDeviceKeyPersistence: VaultDeviceKeyPersistence, @unchecked Sendable {
    private let secrets: SecretsStore?

    init(configuration: ProviderConfiguration) {
        self.secrets = try? SecretsStore(
            namespace: WardConstants.deviceKeyNamespace,
            accessGroup: configuration.keychainAccessGroup,
            guardMode: .deny
        )
    }

    private struct StoredBlob: Codable {
        let account: String
        let deviceID: String
        let rootDevice: String
        let signSeedB64: String
        let encSeedB64: String
        let syncSnapshotJSON: String
    }

    private func storageKey(for account: String) -> String {
        "device-state-\(account)"
    }

    func saveDeviceState(_ state: VaultPersistedDeviceState) throws {
        guard let secrets, secrets.isDurable else {
            throw ProviderError.failed("Keychain unavailable")
        }
        let blob = StoredBlob(
            account: state.account,
            deviceID: state.deviceID,
            rootDevice: state.rootDevice,
            signSeedB64: state.signSeed.base64EncodedString(),
            encSeedB64: state.encSeed.base64EncodedString(),
            syncSnapshotJSON: state.syncSnapshotJSON
        )
        let data = try JSONEncoder().encode(blob)
        try secrets.set(storageKey(for: state.account), data)
    }

    func loadDeviceState(account: String) throws -> VaultPersistedDeviceState? {
        guard let secrets, secrets.isDurable else { return nil }
        guard let data = try secrets.get(storageKey(for: account)) else { return nil }
        let blob = try JSONDecoder().decode(StoredBlob.self, from: data)
        guard let signSeed = Data(base64Encoded: blob.signSeedB64),
              let encSeed = Data(base64Encoded: blob.encSeedB64)
        else {
            throw ProviderError.failed("Stored device state is corrupted")
        }
        return VaultPersistedDeviceState(
            account: blob.account,
            deviceID: blob.deviceID,
            rootDevice: blob.rootDevice,
            signSeed: signSeed,
            encSeed: encSeed,
            syncSnapshotJSON: blob.syncSnapshotJSON
        )
    }

    func updateSyncSnapshot(account: String, snapshotJSON: String) throws {
        guard let existing = try loadDeviceState(account: account) else {
            throw ProviderError.needsApp(.notEnrolled)
        }
        try saveDeviceState(VaultPersistedDeviceState(
            account: existing.account,
            deviceID: existing.deviceID,
            rootDevice: existing.rootDevice,
            signSeed: existing.signSeed,
            encSeed: existing.encSeed,
            syncSnapshotJSON: snapshotJSON
        ))
    }

    func clearDeviceState(account: String) throws {
        guard let secrets else { return }
        _ = try secrets.delete(signingKey(for: account))
        _ = try secrets.delete(storageKey(for: account))
    }

    /// An item of its own: AutoFill signs in with it before Face ID, without reading the seed that opens things.
    private func signingKey(for account: String) -> String { "device-signing-\(account)" }

    func loadSigningSeed(account: String) throws -> Data? {
        guard let secrets, secrets.isDurable else { return nil }
        return try secrets.get(signingKey(for: account))
    }

    func saveSigningSeed(account: String, signSeed: Data) throws {
        guard let secrets, secrets.isDurable else { throw ProviderError.failed("Keychain unavailable") }
        try secrets.set(signingKey(for: account), signSeed)
    }
}

/// Fail-closed placeholder used only when the device Keychain is unavailable at launch.
private struct UnavailableRootKeyStore: RootKeyStore {
    let protection: RootKeyProtection = .biometryCurrentSet
    func store(_ key: Data) throws { throw ProviderError.failed("Keychain unavailable") }
    func read(reason: String) async throws -> Data { throw ProviderError.verificationFailed }
    func exists() -> Bool { false }
    func remove() throws {}
}
#endif
