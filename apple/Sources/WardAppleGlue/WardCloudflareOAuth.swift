#if canImport(AuthenticationServices) && !os(watchOS)
import AuthenticationServices
import Foundation
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// The system's web sheet for the Cloudflare sign-in (`ward://cloudflare`). The address and what comes back are Rust's
/// (`VaultPhoneAccount.beginCloudflareSignIn`); this only opens one and returns the other.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
enum WardCloudflareOAuth {
    enum Failure: LocalizedError {
        case notStarted
        case cancelled
        case noCallback

        var errorDescription: String? {
            switch self {
            case .notStarted:
                return "Could not start Cloudflare authentication."
            case .cancelled:
                return "Cloudflare sign-in was cancelled."
            case .noCallback:
                return "Cloudflare did not return a valid proof. Try again."
            }
        }
    }

    static let clientID = "3263a35d60a3f79480a79b8ad79e90bf"
    static let redirectURI = "\(WardConstants.urlScheme)://cloudflare"

    static func open(_ url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let provider = PresentationProvider()
            let session = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: WardConstants.urlScheme
            ) { callbackURL, error in
                withExtendedLifetime(provider) {
                    if let error {
                        if let authError = error as? ASWebAuthenticationSessionError,
                           authError.code == .canceledLogin {
                            continuation.resume(throwing: Failure.cancelled)
                        } else {
                            continuation.resume(throwing: error)
                        }
                    } else if let callbackURL {
                        continuation.resume(returning: callbackURL)
                    } else {
                        continuation.resume(throwing: Failure.noCallback)
                    }
                }
            }
            session.presentationContextProvider = provider
            session.prefersEphemeralWebBrowserSession = false
            if !session.start() {
                continuation.resume(throwing: Failure.notStarted)
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
@MainActor
private final class PresentationProvider: NSObject, ASWebAuthenticationPresentationContextProviding, @unchecked Sendable {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        #if canImport(UIKit)
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let key = scenes.flatMap(\.windows).first(where: \.isKeyWindow) {
            return key
        }
        return ASPresentationAnchor()
        #elseif canImport(AppKit)
        return NSApplication.shared.keyWindow ?? NSApplication.shared.windows.first ?? ASPresentationAnchor()
        #else
        return ASPresentationAnchor()
        #endif
    }
}
#endif
