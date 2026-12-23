import AuthenticationServices
import Foundation
import RightKitVaultProvider
import RightKitVaultProviderFFI
import RightPassAppleGlue
import RightPassProviderCore

// The extension's principal class (Info.plist: NSExtensionPrincipalClass = $(PRODUCT_MODULE_NAME).CredentialProviderViewController),
// shared by the iOS and macOS extension targets. It only wires this device's backend into the shared controller.
//
//   iOS    VaultCopyBackend: the sealed vault copy in the App Group and the root key behind biometry, through the Rust
//          static library. No engine is assumed.
//   macOS  passkeys: the running RightPass engine when it answers, else the vault copy; passwords: the vault copy.
//          The engine path is dormant until `engineLocation` is filled in (see README, "Decisions").

final class CredentialProviderViewController: RightPassProviderController {
    /// PLACEHOLDER values; keep them equal to the entitlements.
    private let configuration = ProviderConfiguration.placeholder

    #if os(macOS)
    /// SEAM: where the engine's discovery record and executable are on a Mac. nil leaves the engine path off.
    private let engineLocation: (stateDirectory: URL, executable: URL)? = nil
    #endif

    override func makeEnvironment() -> ProviderEnvironment? {
        #if os(macOS)
        let engine = engineLocation.map {
            VaultProviderEngine(stateDirectory: $0.stateDirectory, executable: $0.executable,
                                app: "rp-passkey", engineName: "rightpass-engine")
        }
        #else
        let engine: VaultProviderEngine? = nil
        #endif
        return ProviderEnvironment.vaultCopy(configuration: configuration, library: VaultCopyFFI(), reasons: .rightPass, engine: engine)
    }
}
