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

/// The C ABI's status codes (`rightpass_apple.h`) as provider errors. Pure, so the table is tested without the library.
public enum VaultCopyStatus {
    public static func providerError(_ code: Int32) -> ProviderError {
        switch code {
        case 2: return .needsApp(.notEnrolled)                 // RPA_NOT_FOUND: no vault file
        case 3, 5: return .needsApp(.vaultKeyMismatch)         // RPA_UNLOCK_FAILED, RPA_VAULT_FORMAT
        case 6, 9: return .recordNotFound                      // RPA_NO_RECORD, RPA_NO_CREDENTIAL
        case 7: return .refused("the saved origins do not include this service")
        case 8: return .refused("the user name differs from the identity's")
        case 10: return .refused("the passkey core refused the request")
        case 11: return .refused("this passkey is device-bound and cannot be signed from the vault copy")
        case 12: return .refused("the person was not verified for this request")
        case 1, 4: return .failed("the request was not valid")
        default: return .failed("the vault library failed")
        }
    }
}
