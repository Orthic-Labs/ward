#if canImport(AuthenticationServices)
import AuthenticationServices
import Foundation
import RightKitVaultProvider
import RightKitVaultProviderFFI
import SwiftUI

// The app's skin on the shared credential provider controller (RightKitVaultProvider `VaultProviderController`): the words
// the person reads and the views they see. Every rule (verification, one request at a time, stale identities, error codes)
// is in RightKitVaultProvider.

@available(iOS 17.0, macOS 14.0, *)
open class WardProviderController: VaultProviderController {
    private let providerModel = ReadOnlyAutoFillProviderModel(hostAppScheme: WardConstants.urlScheme)

    open override func showPhase(_ phase: VaultProviderPhase) {
        switch phase {
        case .verifying:
            providerModel.beginVerifying()
            host(MessageView(message: "Verifying…", close: nil))
        case .creatingPasskey:
            host(MessageView(message: "Creating passkey…", close: nil))
        case .saving:
            host(MessageView(message: "Saving…", close: nil))
        }
    }

    open override func presentNewPasskey(rpID: String, userName: String, onCreate: @escaping () -> Void,
                                         onCancel: @escaping () -> Void) {
        host(ConfirmView(title: "Passkey", detail: "Create one for \(rpID) as \(userName)", action: "Create",
                         confirm: onCreate, cancel: onCancel))
    }

    open override func presentSavePassword(site: String, userName: String, onSave: @escaping () -> Void,
                                           onCancel: @escaping () -> Void) {
        host(ConfirmView(title: "Save Login", detail: "\(userName) for \(site)", action: "Save to Ward",
                         confirm: onSave, cancel: onCancel))
    }

    open override func presentGeneratedPassword(_ password: String, onUse: @escaping () -> Void,
                                                onCancel: @escaping () -> Void) {
        host(ConfirmView(title: "Strong password", detail: password, action: "Use", confirm: onUse, cancel: onCancel))
    }

    open override func presentEntries(_ entries: [LoginEntry], oneTimeCodesOnly: Bool,
                                      onSelect: @escaping (LoginEntry, VaultTextField) -> Void,
                                      onCancel: @escaping () -> Void) {
        host(EntryListView(entries: entries, oneTimeCodesOnly: oneTimeCodesOnly, onSelect: onSelect,
                           onCancel: onCancel))
    }

    open override func generatePassword(rules: String?) -> String? {
        let optionsJSON: String
        if let rules, !rules.isEmpty,
           let encoded = try? JSONSerialization.data(withJSONObject: ["rules": rules]),
           let text = String(data: encoded, encoding: .utf8) {
            optionsJSON = text
        } else {
            optionsJSON = "{}"
        }
        guard let json = try? VaultCopyFFI().generatePassword(optionsJSON: optionsJSON),
              let reply = try? JSONDecoder().decode(Generated.self, from: json) else { return nil }
        return reply.password
    }

    open override func presentCandidates(_ candidates: [PasswordIdentityRecord],
                                         onSelect: @escaping (PasswordIdentityRecord) -> Void,
                                         onCancel: @escaping () -> Void) {
        providerModel.showCandidates(candidates)
        host(CandidateListView(model: providerModel, onSelect: onSelect, onCancel: onCancel))
    }

    open override func presentNeedsApp(_ reason: NeedsAppReason) {
        providerModel.showNeedsApp(reason)
        host(MessageView(
            message: Self.message(for: reason),
            close: { [weak self] in self?.cancel(.userCanceled) }
        ))
    }

    static func message(for reason: NeedsAppReason) -> String {
        switch reason {
        case .notEnrolled: return "Open Ward and turn on AutoFill."
        case .vaultKeyMismatch, .biometricsChanged: return "Open Ward and unlock it once to keep using AutoFill."
        case .engineUnavailable: return "Open Ward and unlock it."
        case .registrationOnThisPath: return "Ward cannot save from here on this device."
        }
    }

    private func host<Content: View>(_ content: Content) {
        embed(content, macOSContentSize: CGSize(width: 360, height: 240))
    }
}

private struct Generated: Decodable { let password: String }

struct ConfirmView: View {
    let title: String
    let detail: String
    let action: String
    let confirm: () -> Void
    let cancel: () -> Void

    var body: some View {
        VStack(spacing: 16) {
            Text(title).font(.headline)
            Text(detail).font(.body.monospaced()).multilineTextAlignment(.center)
            Button(action: confirm) { Text(action).frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
            Button("Cancel", action: cancel)
        }
        .padding(24)
    }
}

struct EntryListView: View {
    let entries: [LoginEntry]
    let oneTimeCodesOnly: Bool
    let onSelect: (LoginEntry, VaultTextField) -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack {
            List(entries) { entry in
                Section(entry.title) {
                    if !oneTimeCodesOnly, !entry.user.isEmpty {
                        Button("Username: \(entry.user)") { onSelect(entry, .username) }
                    }
                    if !oneTimeCodesOnly, entry.hasPassword {
                        Button("Password") { onSelect(entry, .password) }
                    }
                    if entry.hasOneTimeCode {
                        Button("One-time code") { onSelect(entry, .oneTimeCode) }
                    }
                }
            }
            Button("Cancel", action: onCancel).padding(.bottom)
        }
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

@available(iOS 17.0, macOS 14.0, *)
struct CandidateListView: View {
    @Bindable var model: ReadOnlyAutoFillProviderModel
    let onSelect: (PasswordIdentityRecord) -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Text("Choose a login").font(.headline)
            TextField("Filter logins", text: $model.searchQuery)
                .textFieldStyle(.roundedBorder)
            List(model.filteredCandidates, id: \.recordID) { candidate in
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
