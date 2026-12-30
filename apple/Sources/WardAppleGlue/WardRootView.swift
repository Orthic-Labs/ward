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
            WardOnboardingView(assembly: assembly, wasRevoked: assembly.session.phase == .revoked)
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
            backgroundColor.ignoresSafeArea()
            VStack(spacing: 12) {
                Image(systemName: "lock.shield.fill").font(.system(size: 44))
                Text(WardConstants.productName).font(.title2.bold())
            }
        }
        .accessibilityHidden(true)
    }

    private var backgroundColor: Color {
        #if canImport(UIKit)
        return Color(uiColor: .systemBackground)
        #elseif canImport(AppKit)
        return Color(nsColor: .windowBackgroundColor)
        #else
        return Color.black
        #endif
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardOnboardingView: View {
    @Bindable var assembly: WardVaultAssembly
    let wasRevoked: Bool
    @State private var login = VaultAccountLogin()
    @State private var masterPassword = ""
    @State private var invitation = ""
    @State private var typedCode = ""
    @State private var cfProof: WardCloudflareOAuth.Proof?
    @State private var cfAuthError: String?
    @State private var recoveryCode = ""
    @State private var newMasterPassword = ""
    @State private var rebindEmail = ""
    @State private var rebindAccountPassword = ""
    @State private var rebindDone = false

    private var account: VaultPhoneAccount { assembly.account }

    var body: some View {
        NavigationStack {
            Form {
                if wasRevoked {
                    Text("This device was removed from your account.").foregroundStyle(.red)
                }
                Section("Ward Account") {
                    TextField("Email", text: $login.email)
                        .autocorrectionDisabled()
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                        #endif
                    SecureField("Account Password", text: $login.accountPassword)
                    TextField("Authenticator Code (if you use one)", text: $login.totp)
                    Button("Create Account") {
                        Task { await account.signUp(email: login.email, accountPassword: login.accountPassword) }
                    }
                }
                Section("Open Your Vault") {
                    SecureField("Master Password", text: $masterPassword)
                    Button("Sign In") {
                        Task {
                            await account.signIn(login, masterPassword: masterPassword)
                            masterPassword = ""
                        }
                    }
                    .disabled(masterPassword.isEmpty)
                }
                Section("Pair With Another Device") {
                    TextField("Pairing Invitation (RPI1~...)", text: $invitation)
                        .autocorrectionDisabled()
                    Button("Start Pairing") { Task { await account.pair(login, invitation: invitation) } }
                        .disabled(invitation.isEmpty)
                    pairing
                }
                Section("Forgot Master Password") {
                    Text("Prove Cloudflare ownership in the system sign-in sheet, then enter your recovery code and a new master password. Your previous code will be retired and replaced.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    Button(cfProof == nil ? "Prove Ownership with Cloudflare" : "Re-verify Cloudflare Ownership") {
                        cfAuthError = nil
                        Task {
                            do {
                                cfProof = try await WardCloudflareOAuth.authenticate()
                            } catch {
                                cfAuthError = error.localizedDescription
                            }
                        }
                    }
                    if cfProof != nil {
                        Label("Cloudflare ownership confirmed", systemImage: "checkmark.shield.fill")
                            .font(.footnote)
                            .foregroundStyle(.green)
                    }
                    if let cfAuthError {
                        Text(cfAuthError).font(.footnote).foregroundStyle(.red)
                    }
                    if let proof = cfProof {
                        DisclosureGroup("Optional: Replace Ward Email Login") {
                            TextField("New Email", text: $rebindEmail)
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.emailAddress)
                                #endif
                            SecureField("New Account Password", text: $rebindAccountPassword)
                            Button("Update Ward Login") {
                                let newEmail = rebindEmail
                                let newPass = rebindAccountPassword
                                rebindAccountPassword = ""
                                Task {
                                    await account.recoverBindEmail(
                                        oauthCode: proof.oauthCode,
                                        codeVerifier: proof.codeVerifier,
                                        redirectURI: proof.redirectURI,
                                        email: newEmail,
                                        accountPassword: newPass
                                    )
                                    if account.error == nil {
                                        rebindDone = true
                                        cfProof = nil
                                    }
                                }
                            }
                            .disabled(rebindEmail.isEmpty || rebindAccountPassword.isEmpty)
                            if rebindDone {
                                Text("Ward login updated. Re-verify Cloudflare below if you also need to reset your master password.")
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    SecureField("Recovery Code (RPR1-...)", text: $recoveryCode)
                    SecureField("New Master Password", text: $newMasterPassword)
                    Button("Recover Vault") {
                        guard let proof = cfProof else { return }
                        let code = recoveryCode
                        let nextPassword = newMasterPassword
                        let optionalLogin: VaultAccountLogin? = login.email.isEmpty ? nil : login
                        recoveryCode = ""
                        newMasterPassword = ""
                        cfProof = nil
                        Task {
                            await account.recover(
                                optionalLogin,
                                oauthCode: proof.oauthCode,
                                codeVerifier: proof.codeVerifier,
                                redirectURI: proof.redirectURI,
                                recoveryCode: code,
                                newPassword: nextPassword
                            )
                        }
                    }
                    .disabled(cfProof == nil || recoveryCode.isEmpty || newMasterPassword.isEmpty)
                }
                if let error = account.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
                if account.busy {
                    Section { ProgressView() }
                }
                Section { WardAutoFillStatusView() }
            }
            .disabled(account.busy)
            .navigationTitle(WardConstants.productName)
        }
    }

    @ViewBuilder
    private var pairing: some View {
        switch account.screen?.screen {
        case "waiting_offer", "waiting_bundle":
            Text("Waiting for your other device.")
            Button("Check Again") { Task { await account.step() } }
        case "confirm_code":
            Text(account.screen?.code ?? "").font(.title.monospaced().bold())
            TextField("Code shown on the other device", text: $typedCode)
            Button("Confirm Code") {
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
                Section("New Recovery Code") {
                    Text("Your previous recovery code has been retired. Save this new code somewhere safe; it is shown once.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    Text(code)
                        .font(.body.monospaced().bold())
                        .textSelection(.enabled)
                    Button("Copy Recovery Code") { WardClipboard.copy(code) }
                }
                Section {
                    Toggle("I have saved this new recovery code", isOn: $confirmed)
                    Button("Continue to Vault") { onSaved() }
                        .disabled(!confirmed)
                }
            }
            .navigationTitle("Recovery Complete")
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardUnlockView: View {
    @Bindable var session: VaultSessionLockController
    let onUnlocked: () -> Void
    @State private var showPassword = false

    var body: some View {
        VStack(spacing: 16) {
            Spacer()
            Image(systemName: "lock.shield.fill").font(.system(size: 52))
            Text("Ward is locked").font(.title2.bold())
            if let error = session.lastError {
                Text(error).foregroundStyle(.red).multilineTextAlignment(.center)
            }
            Spacer()
            // The system prompt offers the iPhone passcode when Face ID or Touch ID does not succeed.
            Button {
                Task {
                    if await session.unlockWithBiometry(reason: WardConstants.unlockPrompt) {
                        onUnlocked()
                    }
                }
            } label: {
                Text("Unlock with \(session.biometryKind.systemName)").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(session.phase == .unlocking)
            Button {
                showPassword = true
            } label: {
                Text("Use master password").frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
        }
        .padding(24)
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

    var body: some View {
        NavigationStack {
            Form {
                Section("Master Password") {
                    Text(reason)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    SecureField("Master Password", text: $password)
                }
                if let error = session.lastError {
                    Section { Text(error).foregroundStyle(.red) }
                }
                Section {
                    Button("Unlock") {
                        Task {
                            if await session.enrolWithPassphrase(password: password) {
                                password = ""
                                                    onUnlocked()
                            }
                        }
                    }
                    .disabled(password.isEmpty)
                }
            }
            .navigationTitle(WardConstants.productName)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardMainTabsView: View {
    @Bindable var assembly: WardVaultAssembly

    var body: some View {
        TabView {
            WardVaultListView(browser: assembly.browser, session: assembly.session)
                .tabItem { Label("Vault", systemImage: "key.fill") }
            WardGeneratorView(generator: assembly.generator)
                .tabItem { Label("Generator", systemImage: "wand.and.stars") }
            WardSettingsView(assembly: assembly)
                .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }
        }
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
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title).font(.headline)
                        Text(item.subtitle).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
            }
            .searchable(text: $browser.searchQuery, prompt: "Search vault")
            .overlay {
                if browser.isLoading {
                    ProgressView()
                } else if browser.filteredItems.isEmpty {
                    ContentUnavailableView("No Items", systemImage: "key", description: Text("Add a login or passkey to get started."))
                }
            }
            .navigationTitle(WardConstants.productName)
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button("New Login", systemImage: "plus") { showNewLogin = true }
                    Button("Lock", systemImage: "lock.fill") {
                        Task { await session.lock() }
                    }
                }
            }
            .sheet(isPresented: $showNewLogin) {
                WardNewLoginSheet(browser: browser)
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardItemDetailView: View {
    let item: VaultItemSummary
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    let code: () async -> String?
    @State private var oneTimeCode: String?

    var body: some View {
        Form {
            Section("Details") {
                LabeledContent("Title", value: item.title)
                if !item.subtitle.isEmpty {
                    LabeledContent("Username", value: item.subtitle)
                    Button("Copy Username") { WardClipboard.copy(item.subtitle) }
                }
                ForEach(item.origins, id: \.self) { origin in
                    LabeledContent("Site", value: origin)
                }
                if let rpID = item.rpID {
                    LabeledContent("Relying Party", value: rpID)
                }
            }
            if item.kind == .login {
                Section("Password") {
                    if let revealed = browser.revealedPassword {
                        Text(revealed.password).font(.body.monospaced()).textSelection(.enabled)
                        Button("Copy Password") { WardClipboard.copy(revealed.password) }
                        Button("Hide Password") { browser.hideSecrets() }
                    } else {
                        Button("Reveal Password") {
                            Task { await browser.revealPassword(for: item) }
                        }
                    }
                }
                Section("One-Time Code") {
                    if let oneTimeCode {
                        LabeledContent("Code", value: oneTimeCode)
                        Button("Copy Code") { WardClipboard.copy(oneTimeCode) }
                    } else {
                        Button("Show Code") { Task { oneTimeCode = await code() } }
                    }
                }
            } else if item.kind == .card {
                Section("Card") {
                    if let card = browser.revealedCard {
                        LabeledContent("Cardholder", value: card.cardholder)
                        LabeledContent("Number", value: card.number)
                        LabeledContent("Expiry", value: card.expiry)
                        if let cvc = card.cvc { LabeledContent("CVC", value: cvc) }
                        Button("Hide Card") { browser.hideSecrets() }
                    } else {
                        Button("Reveal Card") {
                            Task { await browser.revealCard(for: item) }
                        }
                    }
                }
            }
            if let error = browser.lastError {
                Section { Text(error).foregroundStyle(.red) }
            }
        }
        .navigationTitle(item.title)
        .onDisappear {
            browser.hideSecrets()
            oneTimeCode = nil
        }
    }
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
                    Section { Text(errorText).foregroundStyle(.red) }
                }
            }
            .navigationTitle("New Login")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            do {
                                _ = try await browser.saveNewLogin(draft)
                                dismiss()
                            } catch {
                                errorText = "Could not save login."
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
            Form {
                Section("Generated Password") {
                    if generator.generatedPassword.isEmpty {
                        Text("Tap Generate to create a password.").foregroundStyle(.secondary)
                    } else {
                        Text(generator.generatedPassword)
                            .font(.body.monospaced())
                            .textSelection(.enabled)
                    }
                    Button("Generate Password") { generator.generate() }
                }
                Section("Options") {
                    Stepper("Length: \(generator.length)", value: $generator.length, in: 8...64)
                    Toggle("Lowercase", isOn: $generator.includeLower)
                    Toggle("Uppercase", isOn: $generator.includeUpper)
                    Toggle("Digits", isOn: $generator.includeDigits)
                    Toggle("Symbols", isOn: $generator.includeSymbols)
                    Toggle("Avoid Ambiguous", isOn: $generator.avoidAmbiguous)
                }
                if let error = generator.lastError {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Generator")
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardSettingsView: View {
    @Bindable var assembly: WardVaultAssembly

    var body: some View {
        NavigationStack {
            Form {
                Section("Sync") {
                    LabeledContent("Status", value: status)
                    if assembly.phoneSync.rootRotationOwed {
                        Text("A removed device's key is replaced when you unlock the other device with your password.")
                            .font(.footnote)
                    }
                    Button("Sync Now") { Task { await assembly.phoneSync.sync(manual: true) } }
                }
                Section("AutoFill") {
                    WardAutoFillStatusView()
                }
                Section("Session") {
                    Button("Lock Now") {
                        Task { await assembly.session.lock() }
                    }
                    Button("Sign Out on This Device", role: .destructive) {
                        Task { try? await assembly.phoneSync.forget() }
                    }
                }
            }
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
