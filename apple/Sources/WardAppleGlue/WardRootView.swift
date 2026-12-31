#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import RightKitVaultProvider
import RightKitVaultProviderFFI
import SwiftUI
import WardProviderCore
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Root SwiftUI shell for Ward on iOS. Pure assembly over `RightKitVaultProvider` models (Rule 2.1).
@available(iOS 17.0, macOS 14.0, *)
public struct WardRootView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Bindable private var assembly: WardVaultAssembly

    public init(assembly: WardVaultAssembly) {
        self.assembly = assembly
    }

    public var body: some View {
        guarded
        .onChange(of: scenePhase) { _, next in
            switch next {
            case .background:
                assembly.session.didEnterBackground()
            case .active:
                Task {
                    _ = await assembly.session.didBecomeActive()
                    // Locked: downloads what is new while Face ID runs, and only opening it is left then.
                    if !assembly.session.isUnlocked { assembly.phoneSync.prepare() }
                    await assembly.phoneSync.sync()
                }
            default:
                break
            }
        }
        // Runs while the app is up: the idle lock every five seconds, a sync pass every minute.
        .task {
            var ticks = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                _ = await assembly.session.checkInactivityTimeout()
                ticks += 1
                if ticks % 12 == 0, scenePhase == .active { await assembly.phoneSync.sync() }
            }
        }
        // Earlier test versions stored the key without asking. Cleared once, so that the choice is the person's.
        .task { try? await assembly.session.turnOffDeviceUnlockOnce() }
        // While Ward is open and in front, another device's change comes in as it happens.
        .task(id: assembly.session.isUnlocked && scenePhase == .active) {
            guard assembly.session.isUnlocked, scenePhase == .active else { return }
            await assembly.phoneSync.listen()
        }
        // A pass runs each time the vault opens.
        .task(id: assembly.session.isUnlocked) {
            guard assembly.session.isUnlocked else { return }
            await assembly.phoneSync.sync()
            // What is overdue in the trash goes once everything the other devices did is known here.
            if assembly.phoneSync.syncedAt != nil { _ = try? await assembly.items.purgeDue() }
        }
        // R9 + Contracts 1.2: show the rotated recovery code once at the root level (adopting the recovered vault
        // transitions session.phase away from .unpaired immediately).
        .sheet(isPresented: Binding(
            get: { assembly.account.screen?.newRecoveryCode != nil },
            set: { if !$0 { assembly.account.cancel() } }
        )) {
            WardNewRecoveryCodeView(
                code: assembly.account.screen?.newRecoveryCode ?? "",
                onSaved: { assembly.account.cancel() }
            )
            .interactiveDismissDisabled()
        }
    }

    /// The screens under the cover, and word of each touch: without that the idle lock would close on someone reading.
    @ViewBuilder
    private var guarded: some View {
        let covered = assembly.session.coversPrivacyScreen(sceneActive: scenePhase == .active)
        #if canImport(UIKit)
        content.background {
            WardWindowGuard(covered: covered, used: { assembly.session.recordUserActivity() }) { WardPrivacyVeil() }
        }
        #else
        ZStack {
            content
            if covered { WardPrivacyVeil() }
        }
        .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in assembly.session.recordUserActivity() })
        #endif
    }

    @ViewBuilder
    private var content: some View {
        if assembly.phoneSync.signOutUnfinished {
            WardSignOutUnfinishedView(assembly: assembly)
        } else {
            phases
        }
    }

    @ViewBuilder
    private var phases: some View {
        switch assembly.session.phase {
        case .unpaired, .revoked:
            WardWelcomeView(assembly: assembly, wasRevoked: assembly.session.phase == .revoked)
        case .locked, .unlocking:
            WardUnlockView(session: assembly.session, phoneSync: assembly.phoneSync, onForgot: {
                assembly.recoverNext = true
                Task { try? await assembly.signOut(sendFirst: false) }
            })
        case .biometricsInvalidated:
            WardReenrolView(session: assembly.session)
        case .unlocked:
            WardMainTabsView(assembly: assembly)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardPrivacyVeil: View {
    var body: some View {
        ZStack {
            WardColor.plane.ignoresSafeArea()
            WardMark(size: 72)
        }
        .accessibilityHidden(true)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardMainTabsView: View {
    @Bindable var assembly: WardVaultAssembly

    var body: some View {
        TabView {
            WardItemsView(items: assembly.items, session: assembly.session, phoneSync: assembly.phoneSync)
                .tabItem { Label("Vault", systemImage: "lock") }
            WardGeneratorView(generator: assembly.generator)
                .tabItem { Label("Generator", systemImage: "arrow.triangle.2.circlepath") }
            WardSettingsView(assembly: assembly)
                .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }
        }
        .tint(WardColor.accent)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardGeneratorView: View {
    @Bindable var generator: VaultPasswordGeneratorViewModel<VaultCopyFFI>

    /// Nothing while the choices give no password: the one before does not follow them.
    private var shown: String { generator.lastError == nil ? generator.generatedPassword : "" }
    private var noKind: Bool {
        !(generator.includeLower || generator.includeUpper || generator.includeDigits || generator.includeSymbols)
    }

    var body: some View {
        NavigationStack {
            List {
                Group {
                    Section {
                        Text(shown)
                            .font(.title3.monospaced())
                            .frame(maxWidth: .infinity, minHeight: 76, alignment: .leading)
                            .accessibilityLabel("Password")
                            .accessibilityValue(shown)
                        HStack {
                            WardCopyButton(what: "password") { shown }
                                .disabled(shown.isEmpty)
                            Spacer()
                            Button("New password", systemImage: "arrow.triangle.2.circlepath") { generator.generate() }
                        }
                        .buttonStyle(.borderless)
                        .font(.body.weight(.semibold))
                        .tint(WardColor.on)
                        .frame(minHeight: 44)
                    }
                    Section {
                        Stepper("\(generator.length) characters", value: $generator.length, in: 8...64)
                        Toggle("Small letters", isOn: $generator.includeLower)
                        Toggle("Capital letters", isOn: $generator.includeUpper)
                        Toggle("Digits", isOn: $generator.includeDigits)
                        Toggle("Symbols", isOn: $generator.includeSymbols)
                        Toggle("Leave out look-alikes", isOn: $generator.avoidAmbiguous)
                    }
                    .tint(WardColor.on)
                    if let error = generator.lastError {
                        Section { Text(noKind ? "Turn on at least one kind of character." : error).foregroundStyle(WardColor.bad) }
                    }
                }
                .wardCard()
            }
            .wardList()
            .navigationTitle("Generator")
            .onAppear { if generator.generatedPassword.isEmpty { generator.generate() } }
            // What is shown always follows the choices below it.
            .onChange(of: generator.currentOptions) { generator.generate() }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardSettingsView: View {
    @Bindable var assembly: WardVaultAssembly
    @State private var askSignOut = false
    @State private var signOutProblem: String?

    var body: some View {
        NavigationStack {
            List {
                Group {
                Section("Sync") {
                    LabeledContent("Status", value: status)
                    if case .problem = assembly.phoneSync.state, let at = assembly.phoneSync.lastSyncedAt {
                        LabeledContent("Last synced", value: at.formatted(date: .abbreviated, time: .shortened))
                    }
                    if let waiting = assembly.phoneSync.waitingToUpload, waiting > 0 {
                        LabeledContent("Waiting to send", value: "\(waiting)")
                    }
                    if assembly.phoneSync.blockedBy == .signInNeeded {
                        Text("To sign in again, sign out below. Changes that were not sent are lost when you do.")
                            .font(.footnote)
                    }
                    if assembly.phoneSync.rootRotationOwed {
                        Text("You removed a device. To finish, unlock Ward on your computer with your master password: that changes the vault's key.")
                            .font(.footnote)
                    }
                    Button("Sync now") { Task { await assembly.phoneSync.sync(manual: true) } }
                }
                Section("AutoFill") {
                    WardAutoFillStatusView()
                }
                WardDeviceUnlockSection(session: assembly.session)
                Section("This iPhone") {
                    Button("Lock now") {
                        Task { await assembly.session.lock() }
                    }
                    Button("Sign out on this iPhone", role: .destructive) { askSignOut = true }
                        .foregroundStyle(WardColor.bad)
                    if let signOutProblem { Text(signOutProblem).font(.footnote).foregroundStyle(WardColor.bad) }
                }
                }
                .wardCard()
                Section("About") {
                    LabeledContent("Version", value: Self.version)
                    if let site = URL(string: "https://ward.orthiclabs.com") { Link("ward.orthiclabs.com", destination: site) }
                }
                .wardCard()
                Section {
                    WardWordmark(size: 30)
                        .frame(maxWidth: .infinity)
                        .listRowBackground(Color.clear)
                }
            }
            .wardList()
            .confirmationDialog("Sign out on this iPhone?", isPresented: $askSignOut, titleVisibility: .visible) {
                Button("Sync, then sign out") { signOut(syncFirst: true) }
                Button("Sign out now", role: .destructive) { signOut(syncFirst: false) }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("The vault leaves this iPhone and stays in your Cloudflare account. To come back you need your Ward sign-in and your master password. \(assembly.phoneSync.lastSyncWords)")
            }
            .navigationTitle("Settings")
        }
    }

    /// The version and the build, as a person reads them out when they ask for help.
    private static var version: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "?"
        return "\(version) (\(info?["CFBundleVersion"] as? String ?? "?"))"
    }

    private func signOut(syncFirst: Bool) {
        signOutProblem = nil
        Task {
            do {
                try await assembly.signOut(sendFirst: syncFirst)
            } catch VaultSignOutError.notSent {
                signOutProblem = "Not everything reached your account, so nothing was removed. Try again, or sign out now."
            } catch {
                // What is left has a screen of its own, over everything else.
                signOutProblem = "Signing out did not finish. Try again."
            }
        }
    }

    private var status: String {
        switch assembly.phoneSync.state {
        case .never: return "Not synced yet"
        case .syncing: return "Syncing…"
        case .synced(let at): return "Synced \(at.formatted(date: .abbreviated, time: .shortened))"
        case .problem(let message): return assembly.phoneSync.blockedBy?.words ?? message
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension VaultPhoneSync {
    /// When the vault last changed under the screens.
    var syncedAt: Date? {
        if case .synced(let at) = state { return at }
        return nil
    }

    var lastSyncWords: String {
        guard let at = lastSyncedAt else { return "The last sync did not finish: changes made here may be lost." }
        let since = "Last synced \(at.formatted(date: .abbreviated, time: .shortened)). What changed here since then is only on this iPhone."
        guard let waiting = waitingToUpload, waiting > 0 else { return since }
        return "\(since) That is at least \(waiting == 1 ? "1 change" : "\(waiting) changes")."
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension VaultPhoneSyncBlocker {
    var words: String {
        switch self {
        case .offline: return "No connection. Changes stay on this iPhone and are sent when it is back."
        case .serverUnavailable: return "Your account's server does not answer. Changes stay on this iPhone and are sent when it does."
        case .signInNeeded: return "This iPhone's sign-in was not accepted. Changes stay on this iPhone and are not sent."
        }
    }
}

/// A sign-out that could not remove everything, also after a restart. Nothing else is shown until it is done.
@available(iOS 17.0, macOS 14.0, *)
struct WardSignOutUnfinishedView: View {
    let assembly: WardVaultAssembly

    private var working: Bool { assembly.signingOut }

    private var left: String {
        guard case .incomplete(let steps) = assembly.phoneSync.signOutError, steps == [.autoFillNames] else {
            return "Something of your vault is still on this iPhone."
        }
        return "The names of your logins are still in the iPhone's AutoFill list."
    }

    var body: some View {
        WardStep(title: working ? "Signing out" : "Signing out did not finish",
                 detail: working ? "This can take a minute." : "\(left) Try again. If it keeps failing, restart the iPhone first.") {
            if working { WardWorkingLine() } else { WardTitleLine() }
        } foot: {
            Button("Finish signing out") {
                Task { try? await assembly.signOut(sendFirst: false) }
            }
            .buttonStyle(WardButtonStyle())
            .disabled(working)
        }
    }
}

/// Over the vault only while its changes do not reach the person's other devices.
@available(iOS 17.0, macOS 14.0, *)
struct WardSyncTrouble: View {
    let phoneSync: VaultPhoneSync

    var body: some View {
        if case .problem(let words) = phoneSync.state {
            HStack(spacing: 12) {
                Image(systemName: "exclamationmark.icloud")
                Text(phoneSync.blockedBy?.words ?? words.wardSentence).font(.footnote).frame(maxWidth: .infinity, alignment: .leading)
                Button("Try again") { Task { await phoneSync.sync(manual: true) } }.font(.footnote.weight(.semibold))
            }
            .foregroundStyle(WardColor.ink)
            .padding(.horizontal, 16)
            .frame(minHeight: 48)
            .background(WardColor.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
        }
    }
}

enum WardClipboard {
    static func read() -> String? {
        #if canImport(UIKit)
        let text = UIPasteboard.general.string
        #elseif canImport(AppKit)
        let text = NSPasteboard.general.string(forType: .string)
        #endif
        return text?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
    }

    /// Kept off other devices and cleared by the system after a minute.
    static func copy(_ text: String) {
        #if canImport(UIKit)
        UIPasteboard.general.setItems([["public.utf8-plain-text": text]], options: [
            .localOnly: true,
            .expirationDate: Date().addingTimeInterval(60),
        ])
        #elseif canImport(AppKit)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        #endif
    }
}

/// A code as Rust gave it, and when it runs out.
@available(iOS 17.0, macOS 14.0, *)
struct WardOneTimeCode {
    let code: String
    let until: Date

    var spaced: String { code.count == 6 ? "\(code.prefix(3)) \(code.suffix(3))" : code }

    private struct Reply: Decodable {
        let code: String
        let valid_for_seconds: Double
    }

    @MainActor
    static func read(recordID: String, origin: String?, session: VaultSessionLockController) async -> WardOneTimeCode? {
        guard let origin, let url = ProviderConfiguration.ward.vaultFileURL() else { return nil }
        return try? await session.withActiveRootKey { key in
            let library = VaultCopyFFI()
            let vault = try library.open(path: url.path, key: key)
            defer { library.close(vault) }
            let reply = try VaultCopyAnswer.decode(Reply.self) {
                try library.oneTimeCode(vault, recordID: recordID, serviceURL: origin)
            }
            return WardOneTimeCode(code: reply.code, until: Date().addingTimeInterval(reply.valid_for_seconds))
        }
    }
}

/// Copies one value and says so. The value is asked for only when the button is pressed.
@available(iOS 17.0, macOS 14.0, *)
struct WardCopyButton: View {
    let what: String
    let value: () async -> String?
    @State private var copied = false

    var body: some View {
        Button(copied ? "Copied" : "Copy") {
            Task {
                guard let text = await value() else { return }
                WardClipboard.copy(text)
                copied = true
                AccessibilityNotification.Announcement("Copied. It leaves the clipboard after a minute.").post()
                try? await Task.sleep(for: .seconds(2))
                copied = false
            }
        }
        .accessibilityLabel("Copy \(what)")
    }
}
#endif
