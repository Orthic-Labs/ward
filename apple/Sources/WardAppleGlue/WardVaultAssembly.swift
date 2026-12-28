#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import Foundation
import Observation
import RightKitVaultProvider
import RightKitVaultProviderFFI
import WardProviderCore

/// Ward's Apple app-level identity constants (Rule 2.1: constants & wiring only).
public enum WardConstants {
    public static let productName = "Ward"
    public static let urlScheme = "ward"
    public static let unlockPrompt = "Unlock your Ward vault"
}

/// Thin composition root assembling RightKitVaultProvider view models and controllers
/// with Ward's constants (`ProviderConfiguration.ward`, `VaultCopyReasons.ward`, `VaultCopyFFI`).
/// Contains zero business logic (Rule 2.1).
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class WardVaultAssembly {
    public let configuration: ProviderConfiguration
    public let session: VaultSessionLockController
    public let browser: VaultBrowserViewModel<VaultCopyFFI>
    public let generator: VaultPasswordGeneratorViewModel<VaultCopyFFI>

    public init(configuration: ProviderConfiguration = .ward) {
        self.configuration = configuration
        let library = VaultCopyFFI()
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
            enrolLibrary: library
        )
        let writer = vaultURL.map {
            VaultWriter(library: library, vaultURL: $0, rootKeys: rootKeys, reasons: .ward)
        }
        self.session = session
        self.browser = VaultBrowserViewModel(library: library, vaultURL: vaultURL, session: session, writer: writer)
        self.generator = VaultPasswordGeneratorViewModel(library: library)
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
