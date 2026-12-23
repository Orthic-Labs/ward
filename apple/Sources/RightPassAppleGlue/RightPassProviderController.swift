#if canImport(AuthenticationServices)
import AuthenticationServices
import Foundation
import RightKitVaultProvider
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

// The app's skin on the shared credential provider controller (RightKitVaultProvider `VaultProviderController`): the words
// the person reads and the views they see. Every rule (verification, one request at a time, stale identities, error codes)
// is in RightKitVaultProvider.

@available(iOS 17.0, macOS 14.0, *)
open class RightPassProviderController: VaultProviderController {
    open override func showPhase(_ phase: VaultProviderPhase) {
        switch phase {
        case .verifying: embed(MessageView(message: "Verifying…", close: nil))
        case .creatingPasskey: embed(MessageView(message: "Creating passkey…", close: nil))
        }
    }

    open override func presentCandidates(_ candidates: [PasswordIdentityRecord],
                                         onSelect: @escaping (PasswordIdentityRecord) -> Void,
                                         onCancel: @escaping () -> Void) {
        embed(CandidateListView(candidates: candidates, onSelect: onSelect, onCancel: onCancel))
    }

    open override func presentNeedsApp(_ reason: NeedsAppReason) {
        embed(MessageView(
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

    private var hosted: [AnyObject] = []

    private func embed<Content: View>(_ content: Content) {
        for old in hosted {
            #if canImport(UIKit)
            if let controller = old as? UIViewController {
                controller.willMove(toParent: nil)
                controller.view.removeFromSuperview()
                controller.removeFromParent()
            }
            #elseif canImport(AppKit)
            if let controller = old as? NSViewController {
                controller.view.removeFromSuperview()
                controller.removeFromParent()
            }
            #endif
        }
        hosted.removeAll()
        #if canImport(UIKit)
        let host = UIHostingController(rootView: content)
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
        hosted.append(host)
        #elseif canImport(AppKit)
        preferredContentSize = NSSize(width: 360, height: 240)
        let host = NSHostingController(rootView: content)
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.width, .height]
        view.addSubview(host.view)
        hosted.append(host)
        #endif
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
