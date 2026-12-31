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
//   macOS  Sandboxed AutoFill extension (`com.apple.security.app-sandbox = true`): reads the sealed vault copy
//          (`autofill-vault.rkpv`) written by `ward-engine` into App Group `6KLGD3LLKF.group.com.orthiclabs.ward`
//          and unlocks it with the biometry-gated root key `ward-engine` syncs into shared Data Protection Keychain
//          access group `6KLGD3LLKF.com.orthiclabs.ward.shared` (`ISS-14`).

final class CredentialProviderViewController: WardProviderController {
    private let configuration = ProviderConfiguration.ward

    override func makeEnvironment() -> ProviderEnvironment? {
        return ProviderEnvironment.vaultCopy(configuration: configuration, library: VaultCopyFFI(), reasons: .ward, engine: nil,
                                             deviceKeys: wardDeviceKeys(configuration))
    }
}
