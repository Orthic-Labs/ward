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
        ZStack {
            content
            if assembly.session.coversPrivacyScreen(sceneActive: scenePhase == .active) {
                WardPrivacyVeil()
            }
        }
        .onChange(of: scenePhase) { _, next in
            switch next {
            case .background:
                assembly.session.didEnterBackground()
            case .active:
                Task {
                    _ = await assembly.session.didBecomeActive()
                    await assembly.phoneSync.sync()
                }
            default:
                break
            }
        }
        // Any touch is the person using the app; without this the idle lock would close on someone reading.
        .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in
            assembly.session.recordUserActivity()
        })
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
        // What a pass brought in is listed at once.
        .onChange(of: assembly.phoneSync.state) { _, next in
            if case .synced = next { Task { await assembly.browser.reload() } }
        }
        // A pass runs each time the vault opens.
        .task(id: assembly.session.isUnlocked) {
            guard assembly.session.isUnlocked else { return }
            await assembly.phoneSync.sync()
            await assembly.browser.reload()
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

    @ViewBuilder
    private var content: some View {
        switch assembly.session.phase {
        case .unpaired, .revoked:
            WardWelcomeView(assembly: assembly, wasRevoked: assembly.session.phase == .revoked)
        case .locked, .unlocking:
            WardUnlockView(session: assembly.session, phoneSync: assembly.phoneSync, onForgot: {
                assembly.recoverNext = true
                Task { try? await assembly.phoneSync.forget() }
            }, onUnlocked: {
                Task { await assembly.browser.reload() }
            })
        case .biometricsInvalidated:
            WardReenrolView(session: assembly.session, onUnlocked: {
                Task { await assembly.browser.reload() }
            })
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
            WardVaultListView(browser: assembly.browser, session: assembly.session, phoneSync: assembly.phoneSync)
                .tabItem { Label("Vault", systemImage: "lock") }
            WardGeneratorView(generator: assembly.generator)
                .tabItem { Label("Generator", systemImage: "arrow.triangle.2.circlepath") }
            WardSettingsView(assembly: assembly)
                .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }
        }
        .tint(WardColor.accent)
        .task { await assembly.browser.reload() }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardVaultListView: View {
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    @Bindable var session: VaultSessionLockController
    let phoneSync: VaultPhoneSync
    @State private var showNewLogin = false
    @Environment(\.dynamicTypeSize) private var typeSize

    private var searchPlace: SearchFieldPlacement {
        #if os(iOS)
        return .navigationBarDrawer(displayMode: .always)
        #else
        return .automatic
        #endif
    }

    var body: some View {
        NavigationStack {
            List {
                if browser.searchQuery.isEmpty { WardAutoFillOffer() }
                ForEach(browser.filteredItems) { item in
                NavigationLink {
                    WardItemDetailView(item: item, browser: browser, code: {
                        await WardOneTimeCode.read(item, session: session)
                    })
                } label: {
                    HStack(spacing: 12) {
                        WardTile(title: item.title, symbol: item.kind.wardSymbol)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.title).font(.body.weight(.semibold)).foregroundStyle(WardColor.ink)
                            if !item.subtitle.isEmpty {
                                Text(item.subtitle).font(.footnote).foregroundStyle(WardColor.ink2)
                            }
                        }
                        .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
                    }
                    .frame(minHeight: 44)
                    .accessibilityElement(children: .combine)
                }
                .wardCard()
                }
            }
            .wardList()
            .safeAreaInset(edge: .bottom) { WardSyncTrouble(phoneSync: phoneSync) }
            .searchable(text: $browser.searchQuery, placement: searchPlace, prompt: "Search \(browser.items.count) items")
            .overlay {
                if browser.isLoading {
                    ProgressView()
                } else if browser.items.isEmpty, let error = browser.lastError {
                    VStack(spacing: 14) {
                        Text("Your items could not be read").font(.wardTitle).multilineTextAlignment(.center)
                        Text(error).font(.callout).foregroundStyle(WardColor.ink2).multilineTextAlignment(.center)
                        Button("Try again") { Task { await browser.reload() } }
                            .buttonStyle(WardButtonStyle())
                            .frame(maxWidth: 220)
                    }
                    .foregroundStyle(WardColor.ink)
                    .padding(32)
                } else if browser.filteredItems.isEmpty {
                    empty
                }
            }
            .navigationTitle("Vault")
            #if os(iOS)
            .toolbarTitleDisplayMode(.inlineLarge)
            #endif
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button("Lock", systemImage: "lock.open") { Task { await session.lock() } }
                    Button("New login", systemImage: "plus") { showNewLogin = true }
                }
            }
            .tint(WardColor.ink)
            .sheet(isPresented: $showNewLogin) { WardNewLoginSheet(browser: browser) }
        }
    }

    @ViewBuilder
    private var empty: some View {
        if browser.searchQuery.isEmpty {
            VStack(spacing: 14) {
                Text("Nothing here yet").font(.wardTitle)
                Text("Add a login, or let Ward save one the next time you sign in somewhere.")
                    .font(.callout)
                    .foregroundStyle(WardColor.ink2)
                    .multilineTextAlignment(.center)
                Button("Add a login") { showNewLogin = true }
                    .buttonStyle(WardButtonStyle())
                    .frame(maxWidth: 220)
            }
            .foregroundStyle(WardColor.ink)
            .padding(32)
        } else {
            ContentUnavailableView.search(text: browser.searchQuery)
        }
    }
}

private extension VaultItemKind {
    /// The sign before an item; a login shows its first letter.
    var wardSymbol: String? {
        switch self {
        case .login: return nil
        case .passkey: return "person.badge.key"
        case .card: return "creditcard"
        case .address: return "person"
        case .note: return "doc.text"
        }
    }

    var wardName: String {
        switch self {
        case .login: return "Login"
        case .passkey: return "Passkey"
        case .card: return "Card"
        case .address: return "Address"
        case .note: return "Note"
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardItemDetailView: View {
    let item: VaultItemSummary
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    let code: () async -> WardOneTimeCode?
    @State private var oneTimeCode: WardOneTimeCode?
    @State private var copying = false
    @Environment(\.openURL) private var openURL

    var body: some View {
        List {
            Section {
                VStack(spacing: 8) {
                    WardTile(title: item.title, symbol: item.kind.wardSymbol, size: 52)
                    Text(item.title).font(.title2.bold()).multilineTextAlignment(.center)
                    Text(item.kind.wardName).font(.footnote).foregroundStyle(WardColor.ink2)
                }
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            }
            Group {
                if item.kind == .login { login }
                if item.kind == .card { card }
                if !item.origins.isEmpty || item.rpID != nil {
                    Section {
                        ForEach(item.origins, id: \.self) { origin in
                            WardValueRow(label: "Website") { Text(host(origin)) } actions: {
                                if let url = URL(string: origin), url.scheme == "https" {
                                    Button("Open") { openURL(url) }
                                }
                            }
                        }
                        if let rpID = item.rpID {
                            WardValueRow(label: "Passkey for") { Text(rpID) } actions: { EmptyView() }
                        }
                    }
                }
                if !item.addressLines.isEmpty {
                    Section {
                        WardValueRow(label: "Address") { Text(item.addressLines.joined(separator: "\n")) } actions: {
                            WardCopyButton(what: "address") { item.addressLines.joined(separator: "\n") }
                        }
                    }
                }
                if let error = browser.lastError {
                    Section { Text(error).foregroundStyle(WardColor.bad) }
                }
            }
            .wardCard()
        }
        .wardList()
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .navigationTitle("")
        .onDisappear {
            browser.hideSecrets()
            oneTimeCode = nil
        }
    }

    private var login: some View {
        Section {
            if !item.subtitle.isEmpty {
                WardValueRow(label: "Username") { Text(item.subtitle) } actions: {
                    WardCopyButton(what: "username") { item.subtitle }
                }
            }
            WardValueRow(label: "Password") {
                if let revealed = browser.revealedPassword, !copying {
                    Text(revealed.password).font(.body.monospaced())
                } else {
                    hidden
                }
            } actions: {
                Button(browser.revealedPassword == nil || copying ? "Show" : "Hide") {
                    if browser.revealedPassword == nil {
                        Task { await browser.revealPassword(for: item) }
                    } else {
                        browser.hideSecrets()
                    }
                }
                .accessibilityLabel(browser.revealedPassword == nil ? "Show password" : "Hide password")
                // Copied without being shown, and taken out of memory again.
                WardCopyButton(what: "password") {
                    if let shown = browser.revealedPassword { return shown.password }
                    copying = true
                    defer {
                        browser.hideSecrets()
                        copying = false
                    }
                    await browser.revealPassword(for: item)
                    return browser.revealedPassword?.password
                }
            }
            if let oneTimeCode {
                WardValueRow(label: "One-time code") {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(oneTimeCode.spaced).font(.wardCode)
                        TimelineView(.periodic(from: .now, by: 1)) { time in
                            Text("\(max(0, Int(oneTimeCode.until.timeIntervalSince(time.date).rounded()))) s left")
                                .font(.footnote)
                                .foregroundStyle(WardColor.ink2)
                        }
                    }
                } actions: {
                    WardCopyButton(what: "one-time code") { oneTimeCode.code }
                }
            }
        }
        // Read when the page opens and again when each code runs out. No row without a code.
        .task {
            while !Task.isCancelled {
                oneTimeCode = await code()
                guard let until = oneTimeCode?.until else { return }
                try? await Task.sleep(for: .seconds(max(1, until.timeIntervalSinceNow)))
            }
        }
    }

    private var card: some View {
        Section {
            if let card = browser.revealedCard {
                WardValueRow(label: "Name on card") { Text(card.cardholder) } actions: {
                    WardCopyButton(what: "name on card") { card.cardholder }
                }
                WardValueRow(label: "Number") { Text(card.number).font(.body.monospaced()) } actions: {
                    WardCopyButton(what: "card number") { card.number }
                }
                WardValueRow(label: "Expires") { Text(card.expiry) } actions: {
                    WardCopyButton(what: "expiry date") { card.expiry }
                }
                if let cvc = card.cvc {
                    WardValueRow(label: "Security code") { Text(cvc).font(.body.monospaced()) } actions: {
                        WardCopyButton(what: "security code") { cvc }
                    }
                }
                Button("Hide card") { browser.hideSecrets() }
            } else {
                WardValueRow(label: "Card number") { hidden } actions: {
                    Button("Show") { Task { await browser.revealCard(for: item) } }
                }
            }
        }
    }

    private var hidden: some View {
        WardLine()
            .stroke(WardColor.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            .frame(width: 96, height: 18)
            .accessibilityLabel("Hidden")
    }

    private func host(_ origin: String) -> String { URL(string: origin)?.host() ?? origin }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardNewLoginSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    @State private var draft = VaultLoginDraft()
    @State private var errorText: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Login") {
                    TextField("Title", text: $draft.title)
                    TextField("Website (https://...)", text: $draft.origin)
                        .autocorrectionDisabled()
                    TextField("Username", text: $draft.username)
                        .autocorrectionDisabled()
                    SecureField("Password", text: $draft.password)
                }
                if let errorText {
                    Section { Text(errorText).foregroundStyle(WardColor.bad) }
                }
            }
            .wardList()
            .navigationTitle("New login")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            do {
                                _ = try await browser.saveNewLogin(draft)
                                dismiss()
                            } catch {
                                errorText = "The login was not saved. Try again."
                            }
                        }
                    }
                    .disabled(!draft.isValidForSave)
                }
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardGeneratorView: View {
    @Bindable var generator: VaultPasswordGeneratorViewModel<VaultCopyFFI>

    var body: some View {
        NavigationStack {
            List {
                Group {
                    Section {
                        Text(generator.generatedPassword)
                            .font(.title3.monospaced())
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, minHeight: 76, alignment: .leading)
                            .accessibilityLabel("Password")
                            .accessibilityValue(generator.generatedPassword)
                        HStack {
                            WardCopyButton(what: "password") { generator.generatedPassword }
                                .disabled(generator.generatedPassword.isEmpty)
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
                        Section { Text(error).foregroundStyle(WardColor.bad) }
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
                    if assembly.phoneSync.rootRotationOwed {
                        Text("A removed device's key is replaced when you unlock the other device with your password.")
                            .font(.footnote)
                    }
                    Button("Sync now") { Task { await assembly.phoneSync.sync(manual: true) } }
                }
                Section("AutoFill") {
                    WardAutoFillStatusView()
                }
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

    private func signOut(syncFirst: Bool) {
        signOutProblem = nil
        Task {
            if syncFirst {
                await assembly.phoneSync.sync(manual: true)
                guard case .synced = assembly.phoneSync.state else {
                    signOutProblem = "The sync did not finish, so nothing was removed. Try again, or sign out now."
                    return
                }
            }
            do {
                try await assembly.phoneSync.forget()
            } catch {
                signOutProblem = "Signing out did not finish. Try again."
            }
        }
    }

    private var status: String {
        switch assembly.phoneSync.state {
        case .never: return "Not synced yet"
        case .syncing: return "Syncing…"
        case .synced(let at): return "Synced \(at.formatted(date: .omitted, time: .shortened))"
        case .problem(let message): return message
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension VaultPhoneSync {
    var lastSyncWords: String {
        guard case .synced(let at) = state else { return "The last sync did not finish: changes made here may be lost." }
        return "Last synced \(at.formatted(date: .abbreviated, time: .shortened))."
    }
}

/// Over the vault only while its changes do not reach the person's other devices.
@available(iOS 17.0, macOS 14.0, *)
private struct WardSyncTrouble: View {
    let phoneSync: VaultPhoneSync

    var body: some View {
        if case .problem(let words) = phoneSync.state {
            HStack(spacing: 12) {
                Image(systemName: "exclamationmark.icloud")
                Text(words.wardSentence).font(.footnote).frame(maxWidth: .infinity, alignment: .leading)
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
    static func read(_ item: VaultItemSummary, session: VaultSessionLockController) async -> WardOneTimeCode? {
        guard let origin = item.origins.first, let url = ProviderConfiguration.ward.vaultFileURL() else { return nil }
        return try? await session.withActiveRootKey { key in
            let library = VaultCopyFFI()
            let vault = try library.open(path: url.path, key: key)
            defer { library.close(vault) }
            let reply = try VaultCopyAnswer.decode(Reply.self) {
                try library.oneTimeCode(vault, recordID: item.recordID, serviceURL: origin)
            }
            return WardOneTimeCode(code: reply.code, until: Date().addingTimeInterval(reply.valid_for_seconds))
        }
    }
}

/// Copies one value and says so. The value is asked for only when the button is pressed.
@available(iOS 17.0, macOS 14.0, *)
private struct WardCopyButton: View {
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
