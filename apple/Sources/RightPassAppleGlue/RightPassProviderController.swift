#if canImport(AuthenticationServices)
import AuthenticationServices
import Foundation
import RightKitVaultProvider
import SwiftUI

// The app's skin on the shared credential provider controller (RightKitVaultProvider `VaultProviderController`): the words
// the person reads and the views they see. Every rule (verification, one request at a time, stale identities, error codes)
// is in RightKitVaultProvider.

@available(iOS 17.0, macOS 14.0, *)
open class RightPassProviderController: VaultProviderController {
    open override func showPhase(_ phase: VaultProviderPhase) {
        switch phase {
        case .verifying: host(MessageView(message: "Verifying…", close: nil))
        case .creatingPasskey: host(MessageView(message: "Creating passkey…", close: nil))
        }
    }

    open override func presentCandidates(_ candidates: [PasswordIdentityRecord],
                                         onSelect: @escaping (PasswordIdentityRecord) -> Void,
                                         onCancel: @escaping () -> Void) {
        host(CandidateListView(candidates: candidates, onSelect: onSelect, onCancel: onCancel))
    }

    open override func presentNeedsApp(_ reason: NeedsAppReason) {
        host(MessageView(
            message: Self.message(for: reason),
            close: { [weak self] in self?.cancel(.userCanceled) }
        ))
    }

    static func message(for reason: NeedsAppReason) -> String {
        switch reason {
        case .notEnrolled: return "Open RightPass and turn on AutoFill."
        case .vaultKeyMismatch, .biometricsChanged: return "Open RightPass and unlock it once to keep using AutoFill."
        case .engineUnavailable: return "Open RightPass and unlock it."
        case .registrationOnThisPath: return "Create this passkey in the RightPass app."
        }
    }

    private func host<Content: View>(_ content: Content) {
        embed(content, macOSContentSize: CGSize(width: 360, height: 240))
    }
}

struct MessageView: View {
    let message: String
    let close: (() -> Void)?

    var body: some View {
        VStack(spacing: 16) {
            Text(message).multilineTextAlignment(.center)
            if let close { Button("Close", action: close) } else { ProgressView() }
        }
        .padding(24)
    }
}

struct CandidateListView: View {
    let candidates: [PasswordIdentityRecord]
    let onSelect: (PasswordIdentityRecord) -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Text("Choose a login").font(.headline)
            List(candidates, id: \.recordID) { candidate in
                Button { onSelect(candidate) } label: {
                    VStack(alignment: .leading) {
                        Text(candidate.title)
                        Text(candidate.user).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
            Button("Cancel", action: onCancel)
        }
        .padding()
    }
}
#endif
