import Foundation
import RightKitVaultProvider

/// RightPass's native provider identity. The shared IDs must match both signed targets.
public extension ProviderConfiguration {
    static let rightPass = ProviderConfiguration(
        // macOS group ids are prefixed with the team id; iOS ones are `group.` ids (see the entitlement templates).
        appGroupID: platformAppGroupID("group.com.orthiclabs.rightpass", teamID: "6KLGD3LLKF"),
        keychainAccessGroup: "6KLGD3LLKF.com.orthiclabs.rightpass.shared",
        rootKeyNamespace: "com.orthiclabs.rightpass.autofill",
        rootKeyAccount: "vault-root-key",
        vaultFileName: "autofill-vault.rpv"
    )
}
