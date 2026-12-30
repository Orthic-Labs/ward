#if canImport(AuthenticationServices) && !os(watchOS)
import AuthenticationServices
import CryptoKit
import Foundation
import Security
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Native Cloudflare OAuth PKCE S256 sheet over `ASWebAuthenticationSession` (`ward://cloudflare`),
/// replacing any manual OAuth/PKCE text entry (R9, Contracts v1.4).
@available(iOS 17.0, macOS 14.0, *)
@MainActor
enum WardCloudflareOAuth {
    struct Proof: Sendable {
        let oauthCode: String
        let codeVerifier: String
        let redirectURI: String
    }

    enum Failure: LocalizedError {
        case randomFailed
        case invalidURL
        case cancelled
        case stateMismatch
        case missingCode

        var errorDescription: String? {
            switch self {
            case .randomFailed, .invalidURL:
                return "Could not start Cloudflare authentication."
            case .cancelled:
                return "Cloudflare sign-in was cancelled."
            case .stateMismatch, .missingCode:
                return "Cloudflare did not return a valid proof. Try again."
            }
        }
    }

    static let clientID = "3263a35d60a3f79480a79b8ad79e90bf"
    static let redirectURI = "\(WardConstants.urlScheme)://cloudflare"
    static let authorizeURL = "https://dash.cloudflare.com/oauth2/auth"
    static let scopes = "account-settings.read memberships.read workers-scripts.read workers-scripts.write d1.read d1.write workers-r2.read workers-r2.write"

    static func authenticate() async throws -> Proof {
        let verifier = try randomBase64URL(byteCount: 32)
        let state = try randomBase64URL(byteCount: 16)
        let challenge = base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))

        var components = URLComponents(string: authorizeURL)
        components?.queryItems = [
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "scope", value: scopes),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
        ]
        guard let url = components?.url else { throw Failure.invalidURL }

        let callbackURL = try await runSession(url: url, callbackScheme: WardConstants.urlScheme)
        guard let returned = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false),
              returned.queryItems?.first(where: { $0.name == "state" })?.value == state
        else {
            throw Failure.stateMismatch
        }
        guard let code = returned.queryItems?.first(where: { $0.name == "code" })?.value,
              !code.isEmpty
        else {
            throw Failure.missingCode
        }
        return Proof(oauthCode: code, codeVerifier: verifier, redirectURI: redirectURI)
    }

    private static func runSession(url: URL, callbackScheme: String) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let provider = PresentationProvider()
            let session = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: callbackScheme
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
                        continuation.resume(throwing: Failure.missingCode)
                    }
                }
            }
            session.presentationContextProvider = provider
            session.prefersEphemeralWebBrowserSession = false
            if !session.start() {
                continuation.resume(throwing: Failure.invalidURL)
            }
        }
    }

    private static func randomBase64URL(byteCount: Int) throws -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw Failure.randomFailed
        }
        return base64URL(Data(bytes))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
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
