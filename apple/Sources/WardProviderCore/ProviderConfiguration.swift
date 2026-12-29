import Foundation
import RightKitVaultProvider

/// Ward's native provider identity. The shared IDs must match both signed targets.
public extension ProviderConfiguration {
    static let ward = ProviderConfiguration(
        // macOS group ids are prefixed with the team id; iOS ones are `group.` ids (see the entitlement templates).
        appGroupID: platformAppGroupID("group.com.orthiclabs.ward", teamID: "6KLGD3LLKF"),
        keychainAccessGroup: "6KLGD3LLKF.com.orthiclabs.ward.shared",
        rootKeyNamespace: "com.orthiclabs.ward.autofill",
        rootKeyAccount: "vault-root-key",
        vaultFileName: "autofill-vault.rkpv",
        // Face ID or Touch ID, with the device passcode as the fallback.
        rootKeyProtection: .userPresenceWithBiometricGate
    )
}
