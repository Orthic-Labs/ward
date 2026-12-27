import AuthenticationServices
import Foundation
import RightKitVaultProvider
import RightKitVaultProviderFFI
import WardAppleGlue
import WardProviderCore

// The extension's principal class (Info.plist: NSExtensionPrincipalClass = $(PRODUCT_MODULE_NAME).CredentialProviderViewController),
// shared by the iOS and macOS extension targets. It only wires this device's backend into the shared controller.
//
//   iOS    VaultCopyBackend: the sealed vault copy in the App Group and the root key behind biometry, through the Rust
//          static library. No engine is assumed.
//   macOS  passkeys: the running Ward engine when it answers, else the vault copy; passwords: the vault copy.
//          The engine path is dormant until `engineLocation` is filled in (see README, "Decisions").

final class CredentialProviderViewController: WardProviderController {
    private let configuration = ProviderConfiguration.rightPass

    #if os(macOS)
    /// SEAM: where the engine's discovery record and executable are on a Mac. nil leaves the engine path off.
    private let engineLocation: (stateDirectory: URL, executable: URL)? = nil
    #endif

    override func makeEnvironment() -> ProviderEnvironment? {
        #if os(macOS)
        let engine = engineLocation.map {
            VaultProviderEngine(stateDirectory: $0.stateDirectory, executable: $0.executable,
                                app: "ward-passkey", engineName: "ward-engine")
        }
        #else
        let engine: VaultProviderEngine? = nil
        #endif
        return ProviderEnvironment.vaultCopy(configuration: configuration, library: VaultCopyFFI(), reasons: .rightPass, engine: engine)
    }
}
