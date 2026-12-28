#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import RightKitVaultProvider
import RightKitVaultProviderFFI
import SwiftUI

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
                Task { _ = await assembly.session.didBecomeActive() }
            default:
                break
            }
        }
        .onOpenURL { url in
            _ = assembly.browser.handleIncomingURL(url, scheme: WardConstants.urlScheme)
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
    @State private var showPairing = false
    @State private var showRecovery = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 24) {
                    VStack(spacing: 12) {
                        Image(systemName: "lock.shield.fill")
                            .font(.system(size: 52))
                            .foregroundStyle(.primary)
                        Text(WardConstants.productName)
                            .font(.largeTitle.bold())
                        if wasRevoked {
                            Text("This device was removed from your account. Pair again or recover access.")
                                .multilineTextAlignment(.center)
                                .foregroundStyle(.red)
                        } else {
                            Text("Pair with a trusted Ward device or sign in with your Recovery Kit.")
                                .multilineTextAlignment(.center)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.top, 24)

                    VStack(spacing: 12) {
                        Button {
                            showPairing = true
                        } label: {
                            Label("Pair with a Trusted Device", systemImage: "qrcode.viewfinder")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)

                        Button {
                            showRecovery = true
                        } label: {
                            Label("Sign In to Recover", systemImage: "key.viewfinder")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.large)

                        if let webURL = URL(string: "https://ward.orthiclabs.com") {
                            Link("New to Ward? Create your vault at ward.orthiclabs.com", destination: webURL)
                                .font(.footnote)
                                .padding(.top, 4)
                        }
                    }

                    Divider()

                    WardAutoFillStatusView()
                }
                .padding(24)
            }
            .sheet(isPresented: $showPairing) {
                WardPairingSheet(pairing: assembly.pairing, syncOrigin: $assembly.syncOrigin)
            }
            .sheet(isPresented: $showRecovery) {
                WardRecoverySheet(recovery: assembly.recovery, syncOrigin: $assembly.syncOrigin)
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardPairingSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var pairing: VaultPairingController
    @Binding var syncOrigin: String
    @State private var invitation = ""
    @State private var enteredCode = ""
    @State private var isWorking = false
    @State private var localError: String?

    var body: some View {
        NavigationStack {
            Form {
                switch pairing.phase {
                case .idle, .failed, .burned:
                    Section("Sync Service & Invitation") {
                        TextField("Sync Server (https://api.example.com)", text: $syncOrigin)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            .keyboardType(.URL)
                            #endif
                        TextField("Pairing Invitation (RPI1~...)", text: $invitation)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            #endif
                    }
                    Section {
                        Button("Start Pairing") {
                            isWorking = true
                            localError = nil
                            Task {
                                defer { isWorking = false }
                                do {
                                    try await pairing.begin(invitation: invitation, serverOrigin: syncOrigin)
                                } catch {
                                    localError = pairing.lastError ?? "Could not start pairing."
                                }
                            }
                        }
                        .disabled(isWorking || syncOrigin.isEmpty || invitation.isEmpty)
                    }

                case .waitingForOffer(let account, _, _):
                    Section("Waiting for Approving Device") {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Waiting for offer on \(account)…")
                        }
                        Button("Check for Offer") {
                            isWorking = true
                            localError = nil
                            Task {
                                defer { isWorking = false }
                                do {
                                    _ = try await pairing.pollForOffer()
                                } catch {
                                    localError = pairing.lastError ?? "Could not check for pairing offer."
                                }
                            }
                        }
                        .disabled(isWorking)
                    }

                case .awaitingCodeConfirmation(let displayedCode, let approver, _):
                    Section("Compare Verification Code") {
                        Text("Confirm the 6-digit code shown on \(approver).")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        Text(displayedCode)
                            .font(.title.monospaced().bold())
                            .frame(maxWidth: .infinity, alignment: .center)
                            .padding(.vertical, 6)
                        TextField("Enter 6-digit code from approving device", text: $enteredCode)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .keyboardType(.numberPad)
                            #endif
                        Button("Confirm Code") {
                            localError = nil
                            do {
                                try pairing.confirmCode(userEnteredCode: enteredCode)
                                enteredCode = ""
                            } catch {
                                localError = pairing.lastError ?? "Code confirmation failed."
                            }
                        }
                        .disabled(enteredCode.trimmingCharacters(in: .whitespaces).isEmpty)
                    }

                case .awaitingBundle:
                    Section("Completing Enrolment") {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Waiting for sealed vault bundle…")
                        }
                        Button("Complete Pairing") {
                            isWorking = true
                            localError = nil
                            Task {
                                defer { isWorking = false }
                                do {
                                    _ = try await pairing.pollForDraftAndCountersign()
                                    _ = try await pairing.pollForBundleAndFinish()
                                } catch {
                                    localError = pairing.lastError ?? "Could not finish pairing yet."
                                }
                            }
                        }
                        .disabled(isWorking)
                    }

                case .completed(let deviceID, _, let generation):
                    Section("Device Paired") {
                        LabeledContent("Device", value: deviceID)
                        LabeledContent("Generation", value: "\(generation)")
                        Button("Done") { dismiss() }
                    }
                }

                if let errorText = localError ?? pairing.lastError {
                    Section {
                        Text(errorText).foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Pair Device")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        pairing.cancel()
                        dismiss()
                    }
                }
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardRecoverySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var recovery: VaultRecoveryController
    @Binding var syncOrigin: String
    @State private var account = ""
    @State private var recoveryCode = ""
    @State private var isWorking = false
    @State private var localError: String?

    var body: some View {
        NavigationStack {
            Form {
                switch recovery.phase {
                case .idle, .failed:
                    Section("Recovery Details") {
                        TextField("Sync Server (https://api.example.com)", text: $syncOrigin)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            .keyboardType(.URL)
                            #endif
                        TextField("Account", text: $account)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            #endif
                        SecureField("Recovery Code (RPR1-...)", text: $recoveryCode)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            #endif
                    }
                    Section {
                        Button("Continue") {
                            isWorking = true
                            localError = nil
                            Task {
                                defer { isWorking = false }
                                do {
                                    _ = try await recovery.beginAndFetchBundle(
                                        account: account,
                                        recoveryCode: recoveryCode,
                                        serverOrigin: syncOrigin
                                    )
                                } catch {
                                    localError = recovery.lastError ?? "Could not start recovery."
                                }
                            }
                        }
                        .disabled(isWorking || syncOrigin.isEmpty || account.isEmpty || recoveryCode.isEmpty)
                    }

                case .authenticating, .enrolling:
                    Section("Recovering Access") {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Verifying recovery credentials…")
                        }
                    }

                case .awaitingRootKey(let recoveredAccount, let generation):
                    Section("Bundle Verified") {
                        LabeledContent("Account", value: recoveredAccount)
                        LabeledContent("Generation", value: "\(generation)")
                        Text("Recovery bundle verified. Unwrap your Account Root Key to finish device enrolment.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }

                case .completed(let deviceID, let generation, let newCode):
                    Section("Recovery Complete") {
                        LabeledContent("Device", value: deviceID)
                        LabeledContent("Generation", value: "\(generation)")
                        Text("Save your new Recovery Code:")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        Text(newCode)
                            .font(.body.monospaced())
                            .textSelection(.enabled)
                        Button("Done") { dismiss() }
                    }
                }

                if let errorText = localError ?? recovery.lastError {
                    Section {
                        Text(errorText).foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Recover Access")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        recovery.cancel()
                        dismiss()
                    }
                }
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardUnlockView: View {
    @Bindable var session: VaultSessionLockController
    let onUnlocked: () -> Void

    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: session.biometryKind.symbolName).font(.system(size: 48))
            Text("Unlock \(WardConstants.productName)").font(.title2.bold())
            if let error = session.lastError {
                Text(error).foregroundStyle(.red).multilineTextAlignment(.center)
            }
            Button("Unlock with \(session.biometryKind.systemName)") {
                Task {
                    if await session.unlockWithBiometry(reason: WardConstants.unlockPrompt) {
                        onUnlocked()
                    }
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(session.phase == .unlocking)
        }
        .padding(24)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardReenrolView: View {
    @Bindable var session: VaultSessionLockController
    let onUnlocked: () -> Void
    @State private var password = ""
    @State private var secretKey = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Biometrics Changed") {
                    Text("Enter your master password and Secret Key once to re-enable biometric unlock and AutoFill.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    SecureField("Master Password", text: $password)
                    TextField("Secret Key", text: $secretKey)
                        .autocorrectionDisabled()
                }
                if let error = session.lastError {
                    Section { Text(error).foregroundStyle(.red) }
                }
                Section {
                    Button("Re-enrol Device") {
                        Task {
                            if await session.enrolWithPassphrase(password: password, secretKey: secretKey) {
                                password = ""
                                secretKey = ""
                                onUnlocked()
                            }
                        }
                    }
                    .disabled(password.isEmpty || secretKey.isEmpty)
                }
            }
            .navigationTitle("Re-enrol \(WardConstants.productName)")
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
            WardSyncAndAutoFillView(assembly: assembly)
                .tabItem { Label("AutoFill", systemImage: "arrow.triangle.2.circlepath") }
        }
        .task { await assembly.browser.reload() }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardVaultListView: View {
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    @Bindable var session: VaultSessionLockController
    @State private var showNewLogin = false
    @State private var showNewPasskey = false

    var body: some View {
        NavigationStack {
            List(browser.filteredItems) { item in
                NavigationLink {
                    WardItemDetailView(item: item, browser: browser)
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
                    Menu {
                        Button("New Login", systemImage: "person.badge.key") { showNewLogin = true }
                        Button("New Passkey", systemImage: "person.badge.shield.checkmark") { showNewPasskey = true }
                    } label: {
                        Image(systemName: "plus")
                    }
                    Button("Lock", systemImage: "lock.fill") {
                        Task { await session.lock() }
                    }
                }
            }
            .sheet(isPresented: $showNewLogin) {
                WardNewLoginSheet(browser: browser)
            }
            .sheet(isPresented: $showNewPasskey) {
                WardNewPasskeySheet(browser: browser, handoff: nil)
            }
            .sheet(item: Binding(
                get: { browser.pendingPasskeyHandoff.map { IdentifiableHandoff(handoff: $0) } },
                set: { if $0 == nil { browser.clearPendingPasskeyHandoff() } }
            )) { item in
                WardNewPasskeySheet(browser: browser, handoff: item.handoff)
            }
        }
    }
}

private struct IdentifiableHandoff: Identifiable {
    let id = UUID()
    let handoff: PasskeyRegistrationHandoff
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardItemDetailView: View {
    let item: VaultItemSummary
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>

    var body: some View {
        Form {
            Section("Details") {
                LabeledContent("Title", value: item.title)
                if !item.subtitle.isEmpty {
                    LabeledContent("Account", value: item.subtitle)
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
                        Button("Hide Password") { browser.hideSecrets() }
                    } else {
                        Button("Reveal Password") {
                            Task { await browser.revealPassword(for: item) }
                        }
                    }
                }
                if let reading = browser.totpReading(for: item) {
                    Section("One-Time Code") {
                        LabeledContent("Code", value: reading.formattedCode)
                        LabeledContent("Expires in", value: "\(reading.remainingSeconds)s")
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
        .onDisappear { browser.hideSecrets() }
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
private struct WardNewPasskeySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var browser: VaultBrowserViewModel<VaultCopyFFI>
    @State private var draft: VaultPasskeyDraft
    @State private var errorText: String?

    init(browser: VaultBrowserViewModel<VaultCopyFFI>, handoff: PasskeyRegistrationHandoff?) {
        self.browser = browser
        self._draft = State(initialValue: VaultPasskeyDraft(
            rpID: handoff?.rpID ?? "",
            userName: handoff?.userName ?? ""
        ))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Host-App Passkey Creation") {
                    TextField("Relying Party (example.com)", text: $draft.rpID)
                        .autocorrectionDisabled()
                    TextField("Username", text: $draft.userName)
                        .autocorrectionDisabled()
                }
                if let errorText {
                    Section { Text(errorText).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Create Passkey")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        Task {
                            do {
                                _ = try await browser.createPasskey(draft)
                                dismiss()
                            } catch {
                                errorText = "Could not create passkey."
                            }
                        }
                    }
                    .disabled(!draft.isValid)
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
private struct WardSyncAndAutoFillView: View {
    @Bindable var assembly: WardVaultAssembly
    @State private var showPairing = false
    @State private var showRecovery = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Personal Sync Service") {
                    TextField("Sync Server (https://api.example.com)", text: $assembly.syncOrigin)
                        .autocorrectionDisabled()
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                        #endif
                    Button("Pair with Another Device") { showPairing = true }
                    Button("Recover Access") { showRecovery = true }
                }
                Section("AutoFill") {
                    WardAutoFillStatusView()
                }
                Section("Session") {
                    Button("Lock Now") {
                        Task { await assembly.session.lock() }
                    }
                    Button("Sign Out on This Device", role: .destructive) {
                        Task { try? await assembly.session.signOut() }
                    }
                }
            }
            .navigationTitle("AutoFill & Sync")
            .sheet(isPresented: $showPairing) {
                WardPairingSheet(pairing: assembly.pairing, syncOrigin: $assembly.syncOrigin)
            }
            .sheet(isPresented: $showRecovery) {
                WardRecoverySheet(recovery: assembly.recovery, syncOrigin: $assembly.syncOrigin)
            }
        }
    }
}
#endif
