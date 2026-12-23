// swift-tools-version: 6.1
import PackageDescription

// RightPass Apple credential provider (W2-04): Xcode-free Swift sources. Nothing here has been built.
//
// The provider's logic (verification of what a backend answers, identity-store sync, the engine backend, enrolment, the
// origin rules and the extension controller) lives in RightKitVaultProvider, in RightKitSwift. This package keeps only what
// is the app's: its identity values (RightPassProviderCore), and its words, choices and views (RightPassAppleGlue). The
// Rust library is reached through RightKitVaultProviderFFI.
//
// The app and the extension targets are Xcode targets (apple/README.md); they link RightPassAppleGlue and the static
// library built from crates/apple-ffi.
let package = Package(
    name: "RightPassApple",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "RightPassProviderCore", targets: ["RightPassProviderCore"]),
        .library(name: "RightPassAppleGlue", targets: ["RightPassAppleGlue"]),
    ],
    dependencies: [
        // RightKitSwift by exact tag, as RightKit's version feed records it (packages/release/rightkit-versions.json `swift`):
        // Keychain access (os-credential-store: RightKitCredentials), the App Group primitives (RightKitStore) and the
        // engine client (RightKitEngineClient). The package identity of the URL is `rightkit`.
        .package(url: "https://github.com/Orthic-Labs/rightkit", exact: "0.13.0"),
    ],
    targets: [
        .target(
            name: "RightPassProviderCore",
            dependencies: [
                .product(name: "RightKitVaultProvider", package: "rightkit"),
            ]
        ),
        .target(
            name: "RightPassAppleGlue",
            dependencies: [
                "RightPassProviderCore",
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
