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
        host(ConfirmView(rows: [("Passkey for", rpID), ("Account", userName)],
                         note: "Ward keeps it and signs you in with it, on all your devices.", action: "Create passkey",
                         confirm: onCreate, cancel: onCancel))
    }

    open override func presentSavePassword(site: String, userName: String, onSave: @escaping () -> Void,
                                           onCancel: @escaping () -> Void) {
        host(ConfirmView(rows: [("Website", site), ("Username", userName)], note: nil, action: "Save to Ward",
                         confirm: onSave, cancel: onCancel))
    }

    open override var offersPasswordUpdate: Bool { true }

    open override func presentPasswordUpdate(site: String, userName: String, title: String,
                                             onUpdate: @escaping () -> Void, onSaveNew: @escaping () -> Void,
                                             onCancel: @escaping () -> Void) {
        host(ConfirmView(rows: [("Saved login", title), ("Website", site), ("Username", userName)],
                         note: "The password saved now is kept under earlier versions of this login.",
                         action: "Update the password", confirm: onUpdate, cancel: onCancel,
                         other: ("Save as a new login", onSaveNew)))
    }

    open override func presentFailure(_ failure: VaultProviderFailure, during task: VaultProviderTask,
                                      onClose: @escaping () -> Void) {
        host(MessageView(message: Self.message(for: failure, during: task), close: onClose))
    }

    static func message(for failure: VaultProviderFailure, during task: VaultProviderTask) -> String {
        let nothing = switch task {
        case .fill: "Nothing was filled."
        case .save: "Nothing was saved."
        case .createPasskey: "No passkey was made."
        }
        switch failure {
        case .verificationFailed: return "You were not recognized. \(nothing) Try again."
        case .notFound: return "Ward no longer has this login. \(nothing) Open Ward once, then try again here."
        case .itemChanged: return "This login changed in the meantime. \(nothing) Try again."
        case .refused: return "This login does not fit this website or app. \(nothing)"
        case .unavailable: return "Ward could not open your vault. \(nothing) Open Ward and unlock it, then try again here."
        case .failed: return "That did not work. \(nothing) Try again."
        }
    }

    open override func presentGeneratedPassword(_ password: String, onUse: @escaping () -> Void,
                                                onCancel: @escaping () -> Void) {
        host(ConfirmView(rows: [("Strong password", password)],
                         note: "It goes into the page. Ward saves it when the page asks to save your login.",
                         action: "Use this password", confirm: onUse, cancel: onCancel))
    }

    open override func presentEntries(_ entries: [LoginEntry], oneTimeCodesOnly: Bool,
                                      onSelect: @escaping (LoginEntry, VaultTextField) -> Void,
                                      onCancel: @escaping () -> Void) {
        host(EntryListView(entries: entries, oneTimeCodesOnly: oneTimeCodesOnly, onSelect: onSelect,
                           onCancel: onCancel))
    }

    open override func generatePassword(rules: String?) -> String? { Self.newPassword(rules: rules) }

    /// Made by the core, with no vault open. nil when it cannot.
    static func newPassword(rules: String?) -> String? {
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

    open override func presentNoMatch(sites: [String], oneTimeCodesOnly: Bool, onClose: @escaping () -> Void) {
        let place = sites.first ?? "this app"
        host(MessageView(
            message: oneTimeCodesOnly
                ? "Ward has no one-time code for \(place). Add its setup key to the login in Ward."
                : "Ward has no login for \(place) yet. \(wardSaveHint)",
            close: onClose
        ))
    }

    open override func presentMasterPassword(wrongPassword: Bool, onSubmit: @escaping (String) -> Void,
                                             onCancel: @escaping () -> Void) {
        host(MasterPasswordView(wrong: wrongPassword, submit: onSubmit, cancel: onCancel))
    }

    open override func presentCandidates(_ candidates: [PasswordIdentityRecord],
                                         onSelect: @escaping (PasswordIdentityRecord) -> Void,
                                         onCancel: @escaping () -> Void) {
        providerModel.showCandidates(candidates)
        host(CandidateListView(model: providerModel, onSelect: onSelect, onCancel: onCancel))
    }

    open override func presentSignInChoices(_ choices: VaultSignInChoices,
                                            onPasskey: @escaping (PasskeyIdentityRecord) -> Void,
                                            onPassword: @escaping (PasswordIdentityRecord) -> Void,
                                            onCancel: @escaping () -> Void) {
        host(WardSignInChoicesView(choices: choices, onPasskey: onPasskey, onPassword: onPassword, onCancel: onCancel))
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
        case .deviceUnlockOff: return "Open Ward and unlock it, then try again here."
        case .tooManyWrongPasswords: return "Too many wrong passwords. Open Ward and unlock it there, then try again here."
        case .passwordNeedsApp:
            return "This vault needs more memory than AutoFill has. Turn on Face ID or Touch ID in Ward, then try again here."
        case .notEnrolled: return "There is no vault on this iPhone yet. Open Ward and sign in, then try again here."
        case .vaultKeyMismatch, .biometricsChanged:
            return "Face ID or your passcode changed. Open Ward, type your master password once, then try again here."
        case .vaultUnreadable: return "The vault on this iPhone cannot be read. Open Ward, then try again here."
        case .engineUnavailable: return "Open Ward and unlock it once, then try again here."
        case .registrationOnThisPath: return "Ward cannot save here. Add this login in Ward itself."
        }
    }

    private func host<Content: View>(_ content: Content) {
        embed(content, macOSContentSize: CGSize(width: 420, height: 420))
    }
}

private struct Generated: Decodable { let password: String }

/// The sheet of the approved AutoFill mockup (I4): Ward and Cancel at the top, white cards, one button at the foot.
@available(iOS 17.0, macOS 14.0, *)
struct WardFillSheet<Content: View, Foot: View>: View {
    let cancel: () -> Void
    @ViewBuilder var content: Content
    @ViewBuilder var foot: Foot

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                WardMark(size: 32)
                Text(WardConstants.productName).font(.body.weight(.semibold))
                Spacer()
                Button("Cancel", action: cancel).font(.body.weight(.semibold)).buttonStyle(.plain).frame(minHeight: 44)
            }
            .padding(.horizontal, 20)
            .padding(.top, 12)
            content.frame(maxHeight: .infinity, alignment: .top)
            VStack(spacing: 10) { foot }.padding(.horizontal, 20).padding(.vertical, 14)
        }
        .foregroundStyle(WardColor.ink)
        .background(WardColor.chrome.ignoresSafeArea())
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct ConfirmView: View {
    let rows: [(label: String, value: String)]
    let note: String?
    let action: String
    let confirm: () -> Void
    let cancel: () -> Void
    /// A second way on, under the first.
    var other: (title: String, go: () -> Void)?
    @State private var pressed = false

    var body: some View {
        WardFillSheet(cancel: cancel) {
            List {
                Section {
                    ForEach(rows, id: \.label) { row in
                        WardValueRow(label: row.label) { Text(row.value).font(.body.monospaced()) } actions: { EmptyView() }
                    }
                } footer: {
                    if let note { Text(note) }
                }
                .wardCard()
            }
            .wardList()
        } foot: {
            Button(action) {
                pressed = true
                confirm()
            }
            .buttonStyle(WardButtonStyle())
            .disabled(pressed)
            if let other {
                Button(other.title) {
                    pressed = true
                    other.go()
                }
                .buttonStyle(WardButtonStyle(role: .plain))
                .disabled(pressed)
            }
        }
    }
}

/// Nothing is stored on this iPhone: the master password, for this one request.
@available(iOS 17.0, macOS 14.0, *)
struct MasterPasswordView: View {
    let wrong: Bool
    let submit: (String) -> Void
    let cancel: () -> Void
    @State private var password = ""
    @State private var busy = false

    var body: some View {
        WardFillSheet(cancel: cancel) {
            VStack(spacing: 14) {
                Text("Open your vault").font(.wardTitle)
                Text(wrong ? "That password did not open it. Try again." : "Ward asks this once, for what you are filling now.")
                    .font(.callout)
                    .foregroundStyle(wrong ? WardColor.bad : WardColor.ink2)
                    .multilineTextAlignment(.center)
                WardField(label: "Master password", kind: .password, text: $password, busy: busy) {
                    let typed = password
                    password = ""
                    busy = true
                    submit(typed)
                }
            }
            .padding(24)
        } foot: {
            EmptyView()
        }
    }
}

/// Logins to take one value from. Each row says whose it is.
@available(iOS 17.0, macOS 14.0, *)
struct EntryListView: View {
    let entries: [LoginEntry]
    let oneTimeCodesOnly: Bool
    let onSelect: (LoginEntry, VaultTextField) -> Void
    let onCancel: () -> Void
    @State private var query = ""

    private var shown: [LoginEntry] {
        query.isEmpty ? entries : entries.filter { "\($0.title) \($0.user)".localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        WardFillSheet(cancel: onCancel) {
            WardFillSearch(query: $query, count: entries.count)
            List(shown) { entry in
                Section {
                    if !oneTimeCodesOnly, !entry.user.isEmpty {
                        row("Username", entry.user) { onSelect(entry, .username) }
                    }
                    if !oneTimeCodesOnly, entry.hasPassword { row("Password", nil) { onSelect(entry, .password) } }
                    if entry.hasOneTimeCode {
                        row("One-time code", oneTimeCodesOnly ? entry.user : nil) { onSelect(entry, .oneTimeCode) }
                    }
                } header: {
                    Text(entry.title)
                }
                .wardCard()
            }
            .wardList()
            .overlay { if shown.isEmpty { WardFillNothing(searching: !query.isEmpty) } }
        } foot: {
            EmptyView()
        }
    }

    private func row(_ label: String, _ value: String?, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).font(.body.weight(.semibold))
                    if let value, !value.isEmpty { Text(value).font(.footnote).foregroundStyle(WardColor.ink2) }
                }
                Spacer()
                Text("Fill").font(.body.weight(.semibold))
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Fill \(label), \(value ?? "")")
    }
}

/// The system asks a password manager to save a login only from iOS 26.2 on.
private var wardSaveHint: String {
    if #available(iOS 26.2, macOS 26.2, *) { return "Sign in once and Ward offers to save it, or add it in Ward." }
    return "Add it in Ward."
}

@available(iOS 17.0, macOS 14.0, *)
struct MessageView: View {
    let message: String
    let close: (() -> Void)?

    var body: some View {
        GeometryReader { space in
            // At the largest text sizes the words are longer than the sheet.
            ScrollView {
                VStack(spacing: 18) {
                    WardMark(size: 48)
                    Text(message).multilineTextAlignment(.center)
                    if let close {
                        Button("Close", action: close).buttonStyle(WardButtonStyle()).frame(maxWidth: 260)
                    } else {
                        ProgressView()
                    }
                }
                .foregroundStyle(WardColor.ink)
                .padding(28)
                .frame(maxWidth: .infinity, minHeight: space.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(WardColor.plane.ignoresSafeArea())
    }
}

/// For a site that asked for a passkey: its passkeys, then its passwords.
@available(iOS 17.0, macOS 14.0, *)
private struct WardSignInChoicesView: View {
    let choices: VaultSignInChoices
    let onPasskey: (PasskeyIdentityRecord) -> Void
    let onPassword: (PasswordIdentityRecord) -> Void
    let onCancel: () -> Void

    var body: some View {
        WardFillSheet(cancel: onCancel) {
            List {
                if !choices.passkeys.isEmpty {
                    Section("Passkeys") {
                        ForEach(choices.passkeys, id: \.credentialID) { passkey in
                            row(passkey.userName, passkey.rpID, symbol: WardItemWords.symbol("passkey")) { onPasskey(passkey) }
                        }
                    }
                }
                if !choices.passwords.isEmpty {
                    Section("Passwords") {
                        ForEach(choices.passwords, id: \.recordID) { login in
                            row(login.user, login.title, symbol: nil) { onPassword(login) }
                        }
                    }
                }
            }
            .wardList()
        } foot: {
            EmptyView()
        }
    }

    private func row(_ user: String, _ place: String, symbol: String?, act: @escaping () -> Void) -> some View {
        Button(action: act) {
            HStack(spacing: 12) {
                WardTile(title: place, symbol: symbol)
                VStack(alignment: .leading, spacing: 2) {
                    Text(user.isEmpty ? "No username" : user).font(.body.weight(.semibold)).foregroundStyle(WardColor.ink)
                    Text(place).font(.footnote).foregroundStyle(WardColor.ink2)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .wardCard()
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct CandidateListView: View {
    @Bindable var model: ReadOnlyAutoFillProviderModel
    let onSelect: (PasswordIdentityRecord) -> Void
    let onCancel: () -> Void

    var body: some View {
        WardFillSheet(cancel: onCancel) {
            WardFillSearch(query: $model.searchQuery, count: model.searchQuery.isEmpty ? model.filteredCandidates.count : .max)
            List(model.filteredCandidates, id: \.recordID) { candidate in
                Button { onSelect(candidate) } label: {
                    HStack(spacing: 12) {
                        WardTile(title: candidate.title)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(candidate.user.isEmpty ? "No username" : candidate.user).font(.body.weight(.semibold))
                            Text(Self.place(candidate)).font(.footnote).foregroundStyle(WardColor.ink2)
                        }
                        Spacer()
                        Text("Fill").font(.body.weight(.semibold))
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .wardCard()
            }
            .wardList()
            .overlay {
                if model.filteredCandidates.isEmpty { WardFillNothing(searching: !model.searchQuery.isEmpty) }
            }
        } foot: {
            EmptyView()
        }
    }

    /// The title, and the site it fills on where the title does not say it.
    private static func place(_ candidate: PasswordIdentityRecord) -> String {
        let site = candidate.origins.first.flatMap { URL(string: $0)?.host() }
        guard let site, site != candidate.title else { return candidate.title }
        return "\(candidate.title) · \(site)"
    }
}

/// Only where there is something to search.
@available(iOS 17.0, macOS 14.0, *)
private struct WardFillSearch: View {
    @Binding var query: String
    let count: Int

    var body: some View {
        if count > 6 {
            TextField("Search your logins", text: $query)
                .autocorrectionDisabled()
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(WardColor.fill, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .padding(.horizontal, 20)
                .padding(.top, 10)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardFillNothing: View {
    let searching: Bool

    var body: some View {
        Text(searching ? "No login matches that." : "Ward has no login for this place yet. \(wardSaveHint)")
            .font(.callout)
            .foregroundStyle(WardColor.ink2)
            .multilineTextAlignment(.center)
            .padding(32)
    }
}
#endif
