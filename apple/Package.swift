// swift-tools-version: 6.1
import PackageDescription

// Ward Apple credential provider (W2-04): Xcode-free Swift sources. Nothing here has been built.
//
// The provider's logic (verification of what a backend answers, identity-store sync, the engine backend, enrolment, the
// origin rules and the extension controller) lives in RightKitVaultProvider, in RightKitSwift. This package keeps only what
// is the app's: its identity values (WardProviderCore), and its words, choices and views (WardAppleGlue). The
// Rust library is reached through RightKitVaultProviderFFI.
//
// The app and the extension targets are Xcode targets (apple/README.md); they link WardAppleGlue and the static
// library built from crates/apple-ffi.
let package = Package(
    name: "WardApple",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "WardProviderCore", targets: ["WardProviderCore"]),
        .library(name: "WardAppleGlue", targets: ["WardAppleGlue"]),
    ],
    dependencies: [
        // RightKitSwift 0.20.0 by its merged revision: its tag waits for a GitHub machine. Back to `exact: "0.20.0"` once
        // the tag is there. It brings Keychain access (os-credential-store: RightKitCredentials), the App Group primitives
        // (RightKitStore) and the engine client (RightKitEngineClient). The package identity of the URL is `rightkit`.
        .package(url: "https://github.com/bogusyogi/rightkit", revision: "a622fc892b5b5bfa9e8326871618dc2c20b23b50"),
    ],
    targets: [
        .target(
            name: "WardProviderCore",
            dependencies: [
                .product(name: "RightKitVaultProvider", package: "rightkit"),
            ]
        ),
        .target(
            name: "WardAppleGlue",
            dependencies: [
                "WardProviderCore",
                .product(name: "RightKitVaultProvider", package: "rightkit"),
                .product(name: "RightKitVaultProviderFFI", package: "rightkit"),
                .product(name: "RightKitCredentials", package: "rightkit"),
                .product(name: "RightKitStore", package: "rightkit"),
                .product(name: "RightKitEngineClient", package: "rightkit"),
            ]
        ),
    ],
    // Swift 5 mode: the AuthenticationServices and LocalAuthentication classes are not Sendable, and strict concurrency
    // errors could not be checked without a compiler. Move to Swift 6 mode when the sources have been built.
    swiftLanguageModes: [.v5]
)
