import RightKitVaultProvider

// This app's side of the vault copy is its words. The binding to the Rust library is RightKitVaultProviderFFI, over the static
// library built from crates/apple-ffi; the sequence around the calls is RightKitVaultProvider's.

/// This app's wording for the verification prompts.
public extension VaultCopyReasons {
    static let ward = VaultCopyReasons(
        fillPassword: "Fill your password",
        chooseLogin: "Choose a login to fill",
        saveLogin: "Save this login",
        signIn: { "Sign in with a passkey for \($0)" },
        createPasskey: { "Create a passkey for \($0)" },
        chooseFillItem: "Choose a card or address to fill",
        fillCard: "Fill a card",
        fillAddress: "Fill an address",
        oneTimeCode: "Fill a one-time code"
    )
}
