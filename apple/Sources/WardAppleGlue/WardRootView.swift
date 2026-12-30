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
            WardRotatedRecoverySheet(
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
            WardUnlockView(session: assembly.session, onUnlocked: {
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

/// A phone without a vault: the ways in, each on a page of its own.
@available(iOS 17.0, macOS 14.0, *)
private struct WardWelcomeView: View {
    @Bindable var assembly: WardVaultAssembly
    let wasRevoked: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Spacer()
                WardMark(size: 72)
                WardWordmark(size: 52).padding(.top, 18)
                Text(wasRevoked
                    ? "This iPhone was removed from your account. Sign in to use it again."
                    : "Your passwords and passkeys, kept in your own Cloudflare account.")
                    .font(.callout)
                    .foregroundStyle(wasRevoked ? WardColor.bad : WardColor.ink2)
                    .multilineTextAlignment(.center)
                    .padding(.top, 10)
                Spacer()
                VStack(spacing: 10) {
                    NavigationLink("Sign in") { WardOnboardingView(assembly: assembly, part: .signIn) }
                        .buttonStyle(WardButtonStyle())
                    NavigationLink("Pair with another device") { WardOnboardingView(assembly: assembly, part: .pair) }
                        .buttonStyle(WardButtonStyle(role: .plain))
                    NavigationLink("I forgot my master password") { WardOnboardingView(assembly: assembly, part: .recover) }
                        .buttonStyle(WardButtonStyle(role: .quiet))
                }
            }
            .padding(24)
            .frame(maxWidth: 520)
            .frame(maxWidth: .infinity)
            .background(WardColor.plane.ignoresSafeArea())
        }
        .tint(WardColor.ink)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardOnboardingView: View {
    enum Part: String { case signIn = "Sign in", pair = "Pair", recover = "Recover" }

    @Bindable var assembly: WardVaultAssembly
    let part: Part
    @State private var login = VaultAccountLogin()
    @State private var masterPassword = ""
    @State private var invitation = ""
    @State private var typedCode = ""
    @State private var cfProof: VaultCloudflareProof?
    @State private var cfAuthError: String?
    @State private var recoveryCode = ""
    @State private var newMasterPassword = ""
    @State private var rebindEmail = ""
    @State private var rebindAccountPassword = ""
    @State private var rebindDone = false

    private var account: VaultPhoneAccount { assembly.account }

    var body: some View {
        Form {
            Group {
                if part != .recover { Section("Ward account") {
                    TextField("Email", text: $login.email)
                        .autocorrectionDisabled()
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                        #endif
                    SecureField("Account password", text: $login.accountPassword)
                    TextField("Authenticator code, if you use one", text: $login.totp)
                    Button("Create account") {
                        Task { await account.signUp(email: login.email, accountPassword: login.accountPassword) }
                    }
                } }
                if part == .signIn { Section("Open your vault") {
                    SecureField("Master password", text: $masterPassword)
                    Button("Sign in") {
                        Task {
                            await account.signIn(login, masterPassword: masterPassword)
                            masterPassword = ""
                        }
                    }
                    .disabled(masterPassword.isEmpty)
                } }
                if part == .pair { Section("Pair with another device") {
                    TextField("Pairing invitation", text: $invitation)
                        .autocorrectionDisabled()
                    Button("Start pairing") { Task { await account.pair(login, invitation: invitation) } }
                        .disabled(invitation.isEmpty)
                    pairing
                } }
                if part == .recover { Section("Forgot your master password") {
                    Text("Sign in to the Cloudflare account that holds your vault. Then enter your recovery code and a new master password. You get a new code; the old one stops working.")
                        .font(.footnote)
                        .foregroundStyle(WardColor.ink2)
                    Button(cfProof == nil ? "Sign in to Cloudflare" : "Sign in to Cloudflare again") {
                        cfAuthError = nil
                        cfProof = nil
                        rebindDone = false
                        Task {
                            do {
                                let signIn = try await account.beginCloudflareSignIn(
                                    clientID: WardCloudflareOAuth.clientID,
                                    redirectURI: WardCloudflareOAuth.redirectURI)
                                let callback = try await WardCloudflareOAuth.open(signIn.url)
                                cfProof = try await account.finishCloudflareSignIn(signIn, callbackURL: callback)
                            } catch {
                                cfAuthError = (error as? WardCloudflareOAuth.Failure)?.errorDescription
                                    ?? "Cloudflare did not return a valid proof. Try again."
                            }
                        }
                    }
                    if cfProof != nil {
                        Label("Cloudflare account confirmed", systemImage: "checkmark.shield.fill")
                            .font(.footnote)
                            .foregroundStyle(WardColor.ok)
                    }
                    if let cfAuthError {
                        Text(cfAuthError).font(.footnote).foregroundStyle(WardColor.bad)
                    }
                    if let proof = cfProof {
                        DisclosureGroup("Change your Ward sign-in too") {
                            TextField("New email", text: $rebindEmail)
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.emailAddress)
                                #endif
                            SecureField("New account password", text: $rebindAccountPassword)
                            Button("Change sign-in") {
                                let newEmail = rebindEmail
                                let newPass = rebindAccountPassword
                                rebindAccountPassword = ""
                                // The proof is good once.
                                cfProof = nil
                                Task {
                                    await account.recoverBindEmail(proof: proof, email: newEmail,
                                                                   accountPassword: newPass)
                                    rebindDone = account.error == nil
                                }
                            }
                            .disabled(rebindEmail.isEmpty || rebindAccountPassword.isEmpty)
                        }
                    }
                    if rebindDone {
                        Text("Your Ward sign-in is changed. Sign in to Cloudflare again to set a new master password too.")
                            .font(.footnote)
                            .foregroundStyle(WardColor.ink2)
                    }
                    SecureField("Recovery code", text: $recoveryCode)
                    SecureField("New master password", text: $newMasterPassword)
                    Button("Recover vault") {
                        guard let proof = cfProof else { return }
                        let code = recoveryCode
                        let nextPassword = newMasterPassword
                        recoveryCode = ""
                        newMasterPassword = ""
                        cfProof = nil
                        Task {
                            await account.recover(proof: proof, recoveryCode: code, newPassword: nextPassword)
                        }
                    }
                    .disabled(cfProof == nil || recoveryCode.isEmpty || newMasterPassword.isEmpty)
                } }
                if let error = account.error {
                    Section { Text(error).foregroundStyle(WardColor.bad) }
                }
                if account.busy {
                    Section { ProgressView() }
                }
            }
            .wardCard()
        }
        .wardList()
        .disabled(account.busy)
        .navigationTitle(part.rawValue)
        // Leaving a page ends what was begun on it, so another way in starts clean. A new recovery code stays until the
        // person has saved it: the root shows it when this page goes.
        .onDisappear { if !account.busy, account.screen?.newRecoveryCode == nil { account.cancel() } }
    }

    @ViewBuilder
    private var pairing: some View {
        switch account.pairing?.screen {
        case "waiting_offer", "waiting_bundle":
            Text("Waiting for your other device.")
            Button("Check again") { Task { await account.step() } }
        case "confirm_code":
            Text(account.pairing?.code ?? "").font(.title.monospaced().bold())
            TextField("Code shown on the other device", text: $typedCode)
            Button("Confirm code") {
                Task {
                    await account.step(code: typedCode)
                    typedCode = ""
                }
            }
            .disabled(typedCode.isEmpty)
        default:
            EmptyView()
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardRotatedRecoverySheet: View {
    let code: String
    let onSaved: () -> Void
    @State private var confirmed = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Your new recovery code") {
                    Text("Your previous recovery code has been retired. Save this new code somewhere safe; it is shown once.")
                        .font(.footnote)
                        .foregroundStyle(WardColor.ink2)
                    Text(code)
                        .font(.body.monospaced().bold())
                        .textSelection(.enabled)
                    Button("Copy recovery code") { WardClipboard.copy(code) }
                }
                Section {
                    Toggle("I have saved this new recovery code", isOn: $confirmed)
                    Button("Open my vault") { onSaved() }
                        .disabled(!confirmed)
                }
            }
            .wardList()
            .navigationTitle("Vault recovered")
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardUnlockView: View {
    @Bindable var session: VaultSessionLockController
    let onUnlocked: () -> Void
    @State private var showPassword = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            WardMark(size: 64)
            Text("Ward is locked")
                .font(.wardTitle)
                .foregroundStyle(WardColor.ink)
                .padding(.top, 18)
                .accessibilityAddTraits(.isHeader)
            WardLine(flat: true)
                .stroke(WardColor.ink, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                .frame(width: 200, height: 40)
                .padding(.top, 14)
                .accessibilityHidden(true)
            if let error = session.lastError {
                Text(error)
                    .font(.callout)
                    .foregroundStyle(WardColor.bad)
                    .multilineTextAlignment(.center)
                    .padding(.top, 14)
            }
            Spacer()
            VStack(spacing: 10) {
                // The system prompt offers the iPhone passcode when Face ID or Touch ID does not succeed.
                Button("Unlock with \(session.biometryKind.systemName)") {
                    Task {
                        if await session.unlockWithBiometry(reason: WardConstants.unlockPrompt) { onUnlocked() }
                    }
                }
                .buttonStyle(WardButtonStyle())
                .disabled(session.phase == .unlocking)
                Button("Use master password") { showPassword = true }
                    .buttonStyle(WardButtonStyle(role: .quiet))
            }
        }
        .padding(24)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .background(WardColor.plane.ignoresSafeArea())
        .sheet(isPresented: $showPassword) {
            WardReenrolView(session: session, reason: "Open your vault with your master password.",
                            onUnlocked: onUnlocked)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardReenrolView: View {
    @Bindable var session: VaultSessionLockController
    var reason = "Enter your master password once to turn Face ID and AutoFill back on."
    let onUnlocked: () -> Void
    @State private var password = ""
    @FocusState private var typing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Master password").font(.wardTitle).accessibilityAddTraits(.isHeader)
            Text(reason).font(.callout).foregroundStyle(WardColor.ink2)
            SecureField("Master password", text: $password)
                .textContentType(.password)
                .focused($typing)
                .submitLabel(.go)
                .onSubmit(unlock)
                .padding(.horizontal, 16)
                .frame(minHeight: 50)
                .background(WardColor.fill, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            if let error = session.lastError {
                Text(error).font(.callout).foregroundStyle(WardColor.bad)
            }
            Button("Unlock", action: unlock)
                .buttonStyle(WardButtonStyle())
                .disabled(password.isEmpty || session.phase == .unlocking)
            Spacer()
        }
        .foregroundStyle(WardColor.ink)
        .padding(24)
        .padding(.top, 12)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .background(WardColor.plane.ignoresSafeArea())
        .onAppear { typing = true }
    }

    private func unlock() {
        guard !password.isEmpty else { return }
        Task {
            if await session.enrolWithPassphrase(password: password) {
                password = ""
                onUnlocked()
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardMainTabsView: View {
    @Bindable var assembly: WardVaultAssembly

    var body: some View {
        TabView {
            WardVaultListView(browser: assembly.browser, session: assembly.session)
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
    @State private var showNewLogin = false

    var body: some View {
        NavigationStack {
            List(browser.filteredItems) { item in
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
                        .lineLimit(1)
                    }
                    .frame(minHeight: 44)
                    .accessibilityElement(children: .combine)
                }
                .wardCard()
            }
            .wardList()
            .searchable(text: $browser.searchQuery, prompt: "Search \(browser.items.count) items")
            .overlay {
                if browser.isLoading {
                    ProgressView()
                } else if browser.filteredItems.isEmpty {
                    empty
                }
            }
            .navigationTitle("Vault")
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
    let code: () async -> String?
    @State private var oneTimeCode: String?
    @State private var noCode = false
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
                            Button("Copy") { WardClipboard.copy(item.addressLines.joined(separator: "\n")) }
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
                    Button("Copy") { WardClipboard.copy(item.subtitle) }
                }
            }
            WardValueRow(label: "Password") {
                if let revealed = browser.revealedPassword {
                    Text(revealed.password).font(.body.monospaced()).textSelection(.enabled)
                } else {
                    hidden
                }
            } actions: {
                if let revealed = browser.revealedPassword {
                    Button("Hide") { browser.hideSecrets() }
                    Button("Copy") { WardClipboard.copy(revealed.password) }
                } else {
                    Button("Show") { Task { await browser.revealPassword(for: item) } }
                }
            }
            WardValueRow(label: "One-time code") {
                if let oneTimeCode {
                    Text(oneTimeCode).font(.wardCode)
                } else if noCode {
                    Text("None saved").foregroundStyle(WardColor.ink2)
                } else {
                    hidden
                }
            } actions: {
                if let oneTimeCode {
                    Button("Copy") { WardClipboard.copy(oneTimeCode) }
                } else if !noCode {
                    Button("Show") {
                        Task {
                            oneTimeCode = await code()
                            noCode = oneTimeCode == nil
                        }
                    }
                }
            }
        }
    }

    private var card: some View {
        Section {
            if let card = browser.revealedCard {
                WardValueRow(label: "Name on card") { Text(card.cardholder) } actions: { EmptyView() }
                WardValueRow(label: "Number") { Text(card.number).font(.body.monospaced()) } actions: {
                    Button("Copy") { WardClipboard.copy(card.number) }
                }
                WardValueRow(label: "Expires") { Text(card.expiry) } actions: { EmptyView() }
                if let cvc = card.cvc {
                    WardValueRow(label: "Security code") { Text(cvc).font(.body.monospaced()) } actions: {
                        Button("Copy") { WardClipboard.copy(cvc) }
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
                            Button("Copy") { WardClipboard.copy(generator.generatedPassword) }
                                .disabled(generator.generatedPassword.isEmpty)
                            Spacer()
                            Button("New password", systemImage: "arrow.triangle.2.circlepath") { generator.generate() }
                        }
                        .buttonStyle(.borderless)
                        .font(.body.weight(.semibold))
                        .tint(WardColor.ink)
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
                    if let error = generator.lastError {
                        Section { Text(error).foregroundStyle(WardColor.bad) }
                    }
                }
                .wardCard()
            }
            .wardList()
            .navigationTitle("Generator")
            .onAppear { if generator.generatedPassword.isEmpty { generator.generate() } }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardSettingsView: View {
    @Bindable var assembly: WardVaultAssembly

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
                    Button("Sign out on this iPhone", role: .destructive) {
                        Task { try? await assembly.phoneSync.forget() }
                    }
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
            .navigationTitle("Settings")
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

private enum WardClipboard {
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

@available(iOS 17.0, macOS 14.0, *)
@MainActor
private enum WardOneTimeCode {
    private struct Reply: Decodable { let code: String }

    static func read(_ item: VaultItemSummary, session: VaultSessionLockController) async -> String? {
        guard let origin = item.origins.first, let url = ProviderConfiguration.ward.vaultFileURL() else { return nil }
        return try? await session.withActiveRootKey { key in
            let library = VaultCopyFFI()
            let vault = try library.open(path: url.path, key: key)
            defer { library.close(vault) }
            return try VaultCopyAnswer.decode(Reply.self) {
                try library.oneTimeCode(vault, recordID: item.recordID, serviceURL: origin)
            }.code
        }
    }
}
#endif
