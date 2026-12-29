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
                WardPairingSheet(assembly: assembly)
            }
            .sheet(isPresented: $showRecovery) {
                WardRecoverySheet(assembly: assembly)
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardPairingSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var assembly: WardVaultAssembly
    /// Pairing that has finished while its vault is not yet installed: installing is retried, pairing is not.
    @State private var paired: VaultPairingCompletion?
    private var pairing: VaultPairingController { assembly.pairing }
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
                        TextField("Sync Server (https://api.example.com)", text: $assembly.syncOrigin)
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
                                    try await pairing.begin(invitation: invitation, serverOrigin: assembly.syncOrigin)
                                } catch {
                                    localError = pairing.lastError ?? "Could not start pairing."
                                }
                            }
                        }
                        .disabled(isWorking || assembly.syncOrigin.isEmpty || invitation.isEmpty)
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
                                    if let done = try await pairing.pollForBundleAndFinish() {
                                        paired = done
                                        await install()
                                    }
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
                        if paired == nil {
                            Button("Done") { dismiss() }
                        } else {
                            Button("Set Up Vault") { Task { await install() } }
                        }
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

    private func install() async {
        guard let done = paired else { return }
        localError = nil
        do {
            try await assembly.phoneSync.install(account: done.account, origin: assembly.syncOrigin,
                                                 headerJSON: done.headerJSON, rootKey: done.rootKey)
            paired = nil
            dismiss()
        } catch {
            localError = "This device is paired, but its vault could not be set up. Try again."
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardRecoverySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var assembly: WardVaultAssembly
    private var recovery: VaultRecoveryController { assembly.recovery }
    @State private var headerJSON = Data()
    @State private var password = ""
    @State private var secretKey = ""
    /// Enrolled, with its vault not yet installed: installing is retried, enrolment is not.
    @State private var enrolled: (completion: VaultRecoveryCompletion, rootKey: Data)?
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
                        TextField("Sync Server (https://api.example.com)", text: $assembly.syncOrigin)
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
                                    headerJSON = try await recovery.beginAndFetchBundle(
                                        account: account,
                                        recoveryCode: recoveryCode,
                                        serverOrigin: assembly.syncOrigin
                                    ).metaJSON
                                } catch {
                                    localError = recovery.lastError ?? "Could not start recovery."
                                }
                            }
                        }
                        .disabled(isWorking || assembly.syncOrigin.isEmpty || account.isEmpty || recoveryCode.isEmpty)
                    }

                case .authenticating, .enrolling:
                    Section("Recovering Access") {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Verifying recovery credentials…")
                        }
                    }

                case .awaitingRootKey(let recoveredAccount, _):
                    Section("Open Your Vault") {
                        LabeledContent("Account", value: recoveredAccount)
                        SecureField("Master Password", text: $password)
                        SecureField("Secret Key", text: $secretKey)
                            .autocorrectionDisabled()
                        Button("Recover") {
                            isWorking = true
                            localError = nil
                            Task {
                                defer { isWorking = false }
                                await enrol(account: recoveredAccount)
                            }
                        }
                        .disabled(isWorking || password.isEmpty)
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
                        if enrolled != nil {
                            Button("Set Up Vault") { Task { await install() } }
                        }
                        if assembly.phoneSync.recoveryPending {
                            Text("Your items are still moving to this iPhone. Keep Ward open and online.")
                                .font(.footnote)
                            Button("Sync Now") { Task { await assembly.phoneSync.sync(manual: true) } }
                        }
                        Button("Done") { dismiss() }
                            .disabled(enrolled != nil)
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

    private func enrol(account: String) async {
        do {
            let rootKey = try await assembly.phoneSync.rootKey(account: account, headerJSON: headerJSON,
                                                               password: password, secretKey: secretKey)
            // No Emergency Kit root device: Rust anchors the signed list and checks this code's device is in it.
            let completion = try await recovery.completeEnrollment(rootKey: rootKey, rootDevice: "", kitGeneration: 0)
            password = ""
            secretKey = ""
            enrolled = (completion, rootKey)
            await install()
        } catch {
            localError = "That password did not open the vault, or the server refused this device."
        }
    }

    private func install() async {
        guard let done = enrolled else { return }
        localError = nil
        // Set before installing: installing opens the vault, which starts the first pass.
        assembly.phoneSync.finishRecovery(oldCode: recoveryCode, newCode: done.completion.newRecoveryCode)
        do {
            try await assembly.phoneSync.install(account: done.completion.account, origin: assembly.syncOrigin,
                                                 headerJSON: headerJSON, rootKey: done.rootKey)
            enrolled = nil
            await assembly.phoneSync.sync(manual: true)
        } catch {
            localError = "This iPhone is enrolled, but its vault could not be set up. Try again."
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
    var reason = "Enter your master password and Secret Key once to turn Face ID and AutoFill back on."
    let onUnlocked: () -> Void
    @State private var password = ""
    @State private var secretKey = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Master Password") {
                    Text(reason)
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
                    Button("Unlock") {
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
