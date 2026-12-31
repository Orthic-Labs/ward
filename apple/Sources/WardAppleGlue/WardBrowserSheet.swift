#if canImport(AuthenticationServices) && !os(watchOS)
import AuthenticationServices
import Foundation
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// The system's web sheet, for the sign-in at Ward's site and for the Cloudflare sign-in of a recovery. The addresses
/// and what comes back are Rust's (`VaultPhoneAccount`); this only opens one and returns the other.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
enum WardBrowserSheet {
    enum Return {
        case customScheme(String)
        /// An address of a site that names this app (`webcredentials` in Ward.entitlements): no other app can take it.
        case https(host: String, path: String)
    }

    enum Failure: LocalizedError {
        case notStarted
        case cancelled
        case noCallback
        case oldSystem

        var errorDescription: String? {
            switch self {
            case .notStarted: return "The sign-in sheet could not open. Try again."
            case .cancelled: return "Sign-in was cancelled."
            case .noCallback: return "The website did not answer. Try again."
            case .oldSystem: return "Update your iPhone to iOS 17.4 or later to sign in."
            }
        }
    }

    static let site = Return.https(host: "ward.orthiclabs.com", path: "/signed-in/app")
    static let cloudflareClientID = "3263a35d60a3f79480a79b8ad79e90bf"
    static let cloudflareReturn = "\(WardConstants.urlScheme)://cloudflare"

    /// `fresh`: the site does not see who signed in on this iPhone before.
    static func open(_ url: URL, returningTo target: Return, fresh: Bool = false) async throws -> URL {
        return try await withCheckedThrowingContinuation { continuation in
            let provider = PresentationProvider()
            let done: ASWebAuthenticationSession.CompletionHandler = { returned, error in
                withExtendedLifetime(provider) {
                    if let returned {
                        continuation.resume(returning: returned)
                    } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                        continuation.resume(throwing: Failure.cancelled)
                    } else {
                        continuation.resume(throwing: error ?? Failure.noCallback)
                    }
                }
            }
            let session: ASWebAuthenticationSession
            if #available(iOS 17.4, macOS 14.4, *) {
                let callback: ASWebAuthenticationSession.Callback = switch target {
                case .customScheme(let scheme): .customScheme(scheme)
                case .https(let host, let path): .https(host: host, path: path)
                }
                session = ASWebAuthenticationSession(url: url, callback: callback, completionHandler: done)
            } else if case .customScheme(let scheme) = target {
                session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme, completionHandler: done)
            } else {
                return continuation.resume(throwing: Failure.oldSystem)
            }
            session.presentationContextProvider = provider
            session.prefersEphemeralWebBrowserSession = fresh
            if !session.start() { continuation.resume(throwing: Failure.notStarted) }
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
