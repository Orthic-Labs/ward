import Foundation
import RightKitVaultProvider

/// This app's identity values on the device. Every value here is a PLACEHOLDER: replace the team id, the bundle ids and the
/// group ids with the real ones, and keep them identical to the entitlement files in `apple/App` and `apple/Extension`.
/// The rules that use these values are in RightKitVaultProvider (`ProviderConfiguration`).
public extension ProviderConfiguration {
    /// The team id is the published one (6KLGD3LLKF). The bundle-id part (`com.example.rightpass`) is a placeholder until the
    /// owner sets the real bundle ids; change it here and in the entitlements together.
    static let placeholder = ProviderConfiguration(
        // macOS group ids are prefixed with the team id; iOS ones are `group.` ids (see the entitlement templates).
        appGroupID: platformGroupID,
        keychainAccessGroup: "6KLGD3LLKF.com.example.rightpass.shared",
        rootKeyNamespace: "com.example.rightpass.autofill",
        rootKeyAccount: "vault-root-key",
        vaultFileName: "autofill-vault.rpv"
    )

    private static var platformGroupID: String {
        #if os(macOS)
        return "6KLGD3LLKF.group.com.example.rightpass"
        #else
        return "group.com.example.rightpass"
        #endif
    }
}
