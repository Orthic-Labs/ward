#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import RightKitVaultProvider
import SwiftUI
import WardProviderCore

// Getting in, after docs/plans/2026-12-29-audit/ward-mockups-iphone-sign-in.html. Every screen is the lock screen's: the
// mark, one sentence, one thing to do.

/// The mark, a sentence, what belongs to it, and at the foot what can be done.
@available(iOS 17.0, macOS 14.0, *)
struct WardStep<Middle: View, Foot: View>: View {
    let title: String
    var detail: String?
    var problem: String?
    @ViewBuilder var middle: Middle
    @ViewBuilder var foot: Foot
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        GeometryReader { space in
            ScrollView {
                VStack(spacing: 0) {
                    // At the largest text sizes the words need the room.
                    if !typeSize.isAccessibilitySize { WardMark(size: 60) }
                    Text(title)
                        .font(.wardTitle)
                        .foregroundStyle(WardColor.ink)
                        .multilineTextAlignment(.center)
                        .padding(.top, 18)
                        .accessibilityAddTraits(.isHeader)
                    middle
                    if let words = problem ?? detail {
                        Text(words)
                            .font(.callout)
                            .foregroundStyle(problem == nil ? WardColor.ink2 : WardColor.bad)
                            .multilineTextAlignment(.center)
                            .padding(.top, 14)
                    }
                }
                .padding(.horizontal, 32)
                .padding(.vertical, 16)
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity, minHeight: space.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 10) { foot }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 14)
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity)
                .background(WardColor.plane)
        }
        .background(WardColor.plane.ignoresSafeArea())
        #if os(iOS)
        .toolbarBackground(.hidden, for: .navigationBar)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .sensoryFeedback(.error, trigger: problem) { _, now in now != nil }
        // The words change in place, which VoiceOver does not notice by itself.
        .onChange(of: problem) { _, now in
            if let now { AccessibilityNotification.Announcement(now).post() }
        }
    }
}

/// The ward line under a title.
@available(iOS 17.0, macOS 14.0, *)
struct WardTitleLine: View {
    var teeth = 0

    var body: some View {
        WardLine(teeth: teeth)
            .stroke(WardColor.ink, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            .frame(width: 200, height: 16)
            .padding(.top, 22)
            .accessibilityHidden(true)
    }
}

/// The one field of a screen, with its button inside.
@available(iOS 17.0, macOS 14.0, *)
struct WardField: View {
    enum Kind { case password, newPassword, code, digits, text }

    let label: String
    let kind: Kind
    @Binding var text: String
    var busy = false
    let go: () -> Void
    @State private var shown = false
    @FocusState private var typing: Bool

    private var prompt: Text { Text(label).foregroundStyle(WardColor.ink2) }
    private var secret: Bool { kind == .password || kind == .newPassword }

    var body: some View {
        HStack(spacing: 8) {
            Group {
                if secret, !shown {
                    SecureField("", text: $text, prompt: prompt)
                } else {
                    TextField("", text: $text, prompt: prompt).autocorrectionDisabled()
                }
            }
            .font(secret ? .body : .body.monospaced())
            .accessibilityLabel(label)
            .focused($typing)
            .submitLabel(.go)
            .onSubmit(send)
            #if os(iOS)
            .textInputAutocapitalization(kind == .code ? .characters : .never)
            .keyboardType(kind == .digits ? .numberPad : .default)
            .textContentType(kind == .password ? .password : kind == .newPassword ? .newPassword : nil)
            #endif
            .frame(minHeight: 54)
            .disabled(busy)
            if secret, !text.isEmpty, !busy {
                Button(shown ? "Hide" : "Show") {
                    shown.toggle()
                    typing = true
                }
                .font(.subheadline.weight(.medium))
                .foregroundStyle(WardColor.ink2)
                .frame(minWidth: 44, minHeight: 44)
            }
            Button(action: send) {
                Group {
                    if busy {
                        ProgressView().tint(WardColor.plane)
                    } else {
                        Image(systemName: "arrow.right").font(.body.weight(.bold))
                    }
                }
                .foregroundStyle(ready ? WardColor.plane : WardColor.ink2)
                .frame(width: 44, height: 44)
                .background(ready ? WardColor.ink : WardColor.fill, in: Circle())
            }
            .disabled(text.isEmpty || busy)
            .accessibilityLabel("Continue: \(label)")
        }
        .buttonStyle(.plain)
        .padding(.leading, 20)
        .padding(.trailing, 5)
        .background(WardColor.card, in: Capsule())
        .overlay { Capsule().strokeBorder(WardColor.ink, lineWidth: 1.5) }
        .foregroundStyle(WardColor.ink)
        .tint(WardColor.accent)
        .onAppear { typing = true }
        .onChange(of: busy) { _, now in if !now { typing = true } }
    }

    private var ready: Bool { busy || !text.isEmpty }

    private func send() {
        guard !text.isEmpty, !busy else { return }
        go()
    }
}

// MARK: - The ways in

/// A phone without a vault.
@available(iOS 17.0, macOS 14.0, *)
struct WardWelcomeView: View {
    enum Page: Hashable { case password, pair, recover }

    @Bindable var assembly: WardVaultAssembly
    let wasRevoked: Bool
    @State private var path: [Page] = []
    @State private var signedIn: VaultSignedIn?
    @State private var trip = WardBrowserTrip()
    /// The website's sign-in ran out while a password or an invitation was asked for.
    @State private var ranOut = false
    /// The account that signed in has no vault: "Get started" makes one.
    @State private var noVault = false
    /// The way whose website is being opened.
    @State private var opening: Page?
    @State private var openingNew = false

    private var account: VaultPhoneAccount { assembly.account }

    var body: some View {
        NavigationStack(path: $path) {
            WardStep(title: wasRevoked ? "This iPhone was removed" : "Your vault, on this iPhone",
                     detail: wasRevoked
                        ? "Another of your devices took it off your account, and the vault left this iPhone. Your items are safe in your Cloudflare account. If you did it, sign in to use this iPhone again. If you did not, change your master password on your other device first."
                        : trip.closed
                        ? "The website was closed before it was done. Open it again to go on."
                        : "Everything in it stays in your own Cloudflare account. Only you can open it. If you have no Cloudflare account yet, make a free one first.",
                     problem: trip.problem
                        ?? (noVault ? "This account has no vault yet. Press Get started to make one."
                            : ranOut ? "Your sign-in at the website ran out. Sign in again and carry on." : nil)) {
                WardTitleLine()
            } foot: {
                if !wasRevoked {
                    Button(waiting(new: true) ? "Opening the website…" : "Get started") { signIn(then: .password, new: true) }
                        .buttonStyle(WardButtonStyle())
                }
                Button(waiting(new: false) ? "Opening the website…" : wasRevoked ? "Sign in" : "I already use Ward") { signIn(then: .password) }
                    .buttonStyle(WardButtonStyle(role: wasRevoked ? .go : .plain))
                Menu("Other ways in") {
                    Button("Pair with another device") { signIn(then: .pair) }
                    Button("I forgot my master password") { path = [.recover] }
                    Button("Sign in with another account") { signIn(then: .password, fresh: true) }
                }
                .buttonStyle(WardButtonStyle(role: .quiet))
            }
            .disabled(trip.running)
            .navigationDestination(for: Page.self) { page in
                switch page {
                case .password:
                    WardOpenVaultView(account: account, signedIn: $signedIn, noVault: $noVault) {
                        account.cancel()
                        path = [.recover]
                    }
                case .pair: WardPairView(account: account, signedIn: $signedIn)
                case .recover: WardRecoverView(account: account)
                }
            }
        }
        .tint(WardColor.ink)
        // Somebody who forgot the master password on a locked iPhone comes here with that way already chosen.
        .onAppear {
            if assembly.recoverNext {
                assembly.recoverNext = false
                path = [.recover]
            }
        }
        // Going back ends what was begun, so another way in starts clean. A new recovery code stays: the root shows it.
        .onChange(of: path) { old, new in
            if new.isEmpty, !old.isEmpty, !account.busy, account.screen?.newRecoveryCode == nil { account.cancel() }
        }
        .onChange(of: signedIn == nil) { _, gone in
            guard gone, path.last != .recover else { return }
            ranOut = !noVault
            path = []
        }
    }

    private func waiting(new: Bool) -> Bool { trip.running && opening == .password && openingNew == new }

    /// `new`: the site shows "Create your account" first and leads through the vault's set-up before it comes back.
    /// `fresh`: the site asks who signs in, also when it knows somebody from before.
    private func signIn(then page: Page, new: Bool = false, fresh: Bool = false) {
        account.cancel()
        ranOut = false
        noVault = false
        (opening, openingNew) = (page, new)
        trip.start(failed: "The website did not finish. Try again.") {
            let begun = try await account.beginSiteSignIn()
            var address = begun.url
            if new, var parts = URLComponents(url: begun.url, resolvingAgainstBaseURL: false) {
                parts.path += "/new"
                address = parts.url ?? begun.url
            }
            let returned = try await WardBrowserSheet.open(address, returningTo: WardBrowserSheet.site, fresh: fresh)
            signedIn = try await account.finishSiteSignIn(begun, returnedURL: returned)
            path = [page]
        }
    }
}

/// One trip through the system's web sheet. Closing the sheet is no fault.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
final class WardBrowserTrip {
    private(set) var running = false
    private(set) var problem: String?
    /// The person closed the sheet before it was done.
    private(set) var closed = false

    func start(failed: String, _ trip: @escaping @MainActor () async throws -> Void) {
        guard !running else { return }
        problem = nil
        closed = false
        running = true
        Task {
            defer { running = false }
            do {
                try await trip()
            } catch WardBrowserSheet.Failure.cancelled {
                closed = true
            } catch let failure as WardBrowserSheet.Failure {
                problem = failure.errorDescription
            } catch ProviderError.failed(let words) {
                problem = words.wardSentence
            } catch {
                problem = failed
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardOpenVaultView: View {
    @Bindable var account: VaultPhoneAccount
    @Binding var signedIn: VaultSignedIn?
    @Binding var noVault: Bool
    let forgot: () -> Void
    @State private var password = ""

    var body: some View {
        WardStep(title: account.busy ? "Opening your vault" : "Open your vault",
                 detail: account.busy
                    ? "This takes a few seconds the first time."
                    : "Your master password opens it. It never leaves this iPhone.",
                 problem: account.error?.wardSentence) {
            if account.busy { WardWorkingLine() } else { WardTitleLine(teeth: password.count) }
        } foot: {
            WardField(label: "Master password", kind: .password, text: $password, busy: account.busy) {
                guard let signedIn else { return }
                let typed = password
                Task {
                    await account.openVault(signedIn, masterPassword: typed)
                    if account.error != nil { password = "" }
                    // Back to the first screen, where a sign-in starts and a vault is made.
                    if account.screen?.code == "not_found" { noVault = true }
                    if ["signed_out", "not_found"].contains(account.screen?.code) { self.signedIn = nil }
                }
            }
            if !account.busy {
                Button("I forgot my master password", action: forgot).buttonStyle(WardButtonStyle(role: .quiet))
            }
        }
        .navigationBarBackButtonHidden(account.busy)
    }
}

/// The line while Ward works: teeth run along it. Still with Reduce Motion.
@available(iOS 17.0, macOS 14.0, *)
struct WardWorkingLine: View {
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        TimelineView(.periodic(from: .now, by: still ? 60 : 0.12)) { time in
            WardTitleLine(teeth: still ? 16 : Int(time.date.timeIntervalSinceReferenceDate / 0.12) % 17)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardPairView: View {
    @Bindable var account: VaultPhoneAccount
    @Binding var signedIn: VaultSignedIn?
    @State private var code = ""
    @State private var nothingCopied = false
    @State private var typing = false
    @State private var invitation = ""

    var body: some View {
        switch account.pairing?.screen {
        case "confirm_code":
            WardStep(title: "Compare the two codes",
                     detail: "Type this code on your other device, and the code it shows here. If they differ, stop: someone else may be trying to join.",
                     problem: account.error?.wardSentence) {
                Text(account.pairing?.code ?? "")
                    .font(.system(.largeTitle, design: .monospaced).weight(.semibold))
                    .foregroundStyle(WardColor.ink)
                    .padding(.top, 20)
                    .accessibilityLabel("The code on this iPhone")
                    .accessibilityValue(account.pairing?.code ?? "")
            } foot: {
                WardField(label: "Code on the other device", kind: .digits, text: $code, busy: account.busy) {
                    let typed = code
                    code = ""
                    Task { await account.step(code: typed) }
                }
                Button("The codes differ. Stop") { account.cancel() }
                    .buttonStyle(WardButtonStyle(role: .quiet))
                    .disabled(account.busy)
            }
        case .some:
            WardStep(title: "Waiting for your other device", detail: "Keep Ward open on both. An invitation works for ten minutes. After that, start again with a new one.",
                     problem: account.error?.wardSentence) {
                WardWorkingLine()
            } foot: {
                Button("Start again") { account.cancel() }
                    .buttonStyle(WardButtonStyle(role: .quiet))
            }
            // The other device answers in its own time; ask until it has.
            .task(id: account.pairing) {
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(2))
                    guard !Task.isCancelled else { return }
                    await account.step()
                }
            }
        case nil:
            WardStep(title: "Pair with your other device",
                     detail: "In Ward on your computer: Agents and devices, Devices, Add a device, Use the sync server. Then copy the invitation it shows.",
                     problem: nothingCopied ? "There was nothing to paste. Copy the invitation first and allow Ward to paste it, or type it in." : account.error?.wardSentence) {
                EmptyView()
            } foot: {
                if typing {
                    WardField(label: "Invitation", kind: .text, text: $invitation, busy: account.busy) {
                        begin(invitation.trimmingCharacters(in: .whitespacesAndNewlines))
                    }
                }
                Button("Paste invitation") {
                    guard let copied = WardClipboard.read() else { return nothingCopied = true }
                    begin(copied)
                }
                .buttonStyle(WardButtonStyle(role: typing ? .plain : .go))
                .disabled(account.busy)
                if !typing {
                    Button("Type it instead") {
                        nothingCopied = false
                        typing = true
                    }
                    .buttonStyle(WardButtonStyle(role: .quiet))
                    .disabled(account.busy)
                }
            }
        }
    }

    private func begin(_ invitation: String) {
        guard let signedIn else { return }
        nothingCopied = false
        Task {
            await account.pair(signedIn, invitation: invitation)
            if account.screen?.code == "signed_out" { self.signedIn = nil }
        }
    }
}

/// The recovery code, then Cloudflare, then the new password. The code comes first: a slip in it must not cost
/// Cloudflare's answer, which is good once.
@available(iOS 17.0, macOS 14.0, *)
private struct WardRecoverView: View {
    @Bindable var account: VaultPhoneAccount
    @State private var trip = WardBrowserTrip()
    @State private var proof: VaultCloudflareProof?
    @State private var recoveryCode = ""
    @State private var codeDone = false
    @State private var codeProblem: String?
    @State private var checking = false
    @State private var askStop = false
    @Environment(\.dismiss) private var dismiss
    @State private var newPassword = ""
    /// The first of the two times it is typed. Nobody can reset it, so a slip must not become the password.
    @State private var firstTyped: String?
    @State private var passwordProblem: String?
    /// Why the password typed so far is easy to guess.
    @State private var weak: [String] = []

    var body: some View {
        if !codeDone {
            codeStep
        } else if proof == nil {
            cloudflareStep
        } else {
            passwordStep
        }
    }

    private var codeStep: some View {
        WardStep(title: "Set a new master password",
                 detail: "Enter the recovery code from the sheet you saved. It starts with RPR1-. After that you confirm the Cloudflare account that holds your vault.",
                 problem: codeProblem
                    ?? account.error.map { "\($0.wardSentence) Check the code, then confirm with Cloudflare once more." }) {
            WardTitleLine()
        } foot: {
            WardField(label: "Recovery code", kind: .code, text: $recoveryCode, busy: checking, go: checkCode)
            if let site = URL(string: "https://ward.orthiclabs.com") {
                Link("I have a recovery passkey (website)", destination: site)
                    .buttonStyle(WardButtonStyle(role: .quiet))
            }
        }
        // Leaving here gives up Cloudflare's answer, if there is one, so it is asked first.
        .navigationBarBackButtonHidden(proof != nil)
        .toolbar {
            if proof != nil {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Back", systemImage: "chevron.backward") { askStop = true }
                }
            }
        }
        .confirmationDialog("Stop setting a new master password?", isPresented: $askStop, titleVisibility: .visible) {
            Button("Stop", role: .destructive) { dismiss() }
            Button("Go on", role: .cancel) {}
        } message: {
            Text("Your master password stays as it is. To try again, confirm with Cloudflare once more.")
        }
    }

    private var cloudflareStep: some View {
        WardStep(title: "Confirm your Cloudflare account",
                 detail: "Sign in to the Cloudflare account that holds your vault. Ward then brings the vault to this iPhone.",
                 problem: trip.problem) {
            WardTitleLine()
        } foot: {
            Button("Continue with Cloudflare") {
                trip.start(failed: "Cloudflare did not confirm your account. Try again.") {
                    let begun = try await account.beginCloudflareSignIn(
                        clientID: WardBrowserSheet.cloudflareClientID,
                        redirectURI: WardBrowserSheet.cloudflareReturn)
                    let returned = try await WardBrowserSheet.open(
                        begun.url, returningTo: .customScheme(WardConstants.urlScheme))
                    proof = try await account.finishCloudflareSignIn(begun, callbackURL: returned)
                }
            }
            .buttonStyle(WardButtonStyle())
            .disabled(trip.running)
        }
        .navigationBarBackButtonHidden()
        .toolbar {
            if !trip.running {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Back", systemImage: "chevron.backward") { codeDone = false }
                }
            }
        }
    }

    private var passwordStep: some View {
        WardStep(title: account.busy ? "Opening your vault"
                    : firstTyped == nil ? "Choose a new master password" : "Type it once more",
                 detail: account.busy
                    ? "This takes a few seconds."
                    : firstTyped != nil
                    ? "Only what you type the same way twice is set."
                    : weak.isEmpty
                    ? "Make it long, and use it nowhere else. Nobody can reset it for you."
                    : "Easy to guess. \(weak.map(WardItemWords.reason).joined(separator: ". ")). A few unrelated words make a better one.",
                 problem: passwordProblem) {
            if account.busy { WardWorkingLine() } else { WardTitleLine(teeth: newPassword.count) }
        } foot: {
            WardField(label: firstTyped == nil ? "New master password" : "The same password again",
                      kind: .newPassword, text: $newPassword, busy: account.busy || checking, go: takePassword)
        }
        .task(id: newPassword) { await rate() }
        // One step back, not out of the recovery: Cloudflare's answer and the code stay.
        .navigationBarBackButtonHidden()
        .toolbar {
            if !account.busy {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Back", systemImage: "chevron.backward") {
                        newPassword = ""
                        passwordProblem = nil
                        if firstTyped == nil { codeDone = false } else { firstTyped = nil }
                    }
                }
            }
        }
    }

    private func checkCode() {
        let typed = recoveryCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        recoveryCode = typed
        codeProblem = nil
        checking = true
        Task {
            defer { checking = false }
            do {
                codeDone = try await account.checkRecoveryCode(typed) == .fine
                if !codeDone {
                    codeProblem = "That is not a whole recovery code. Compare it with your recovery sheet, letter by letter."
                }
            } catch {
                codeProblem = "The code could not be checked. Try again."
            }
        }
    }

    private func rate() async {
        guard firstTyped == nil, !newPassword.isEmpty else { return weak = [] }
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        let rated = try? await account.strength(of: newPassword)
        guard !Task.isCancelled else { return }
        weak = rated?.weak == true ? rated?.reasons ?? [] : []
    }

    private func takePassword() {
        passwordProblem = nil
        guard let first = firstTyped else { return takeFirst() }
        firstTyped = nil
        guard first == newPassword else {
            newPassword = ""
            passwordProblem = "The two were not the same. Choose it again."
            return
        }
        guard let once = proof else { return }
        let (code, password) = (recoveryCode, newPassword)
        Task {
            await account.recover(proof: once, recoveryCode: code, newPassword: password)
            // The proof is good once: after a refusal the way starts again, with its reason.
            guard account.error != nil else { return }
            proof = nil
            codeDone = false
            newPassword = ""
        }
    }

    /// One the vault would refuse is refused here, before it costs Cloudflare's answer.
    private func takeFirst() {
        let typed = newPassword
        checking = true
        Task {
            defer { checking = false }
            if let rated = try? await account.strength(of: typed), !rated.master {
                passwordProblem = "That is too easy to guess for a master password. Use at least 12 characters, best several unrelated words."
                return
            }
            firstTyped = typed
            newPassword = ""
        }
    }
}

/// After a recovery: the new code, shown once.
@available(iOS 17.0, macOS 14.0, *)
struct WardNewRecoveryCodeView: View {
    let code: String
    let onSaved: () -> Void
    @State private var saved = false
    @State private var copied = false

    private static func sheet(_ code: String) -> String {
        """
        Ward recovery code

        \(code)

        Use it with your Cloudflare account to set a new master password, in Ward or at ward.orthiclabs.com. \
        Keep it on paper, away from your devices. Anyone who has both can open your vault.
        Made \(Date.now.formatted(date: .long, time: .omitted)). Older codes no longer work.
        """
    }

    var body: some View {
        WardStep(title: "Save your new recovery code",
                 detail: "The old one no longer works. This one is shown once.") {
            Text(code)
                .font(.title3.monospaced().weight(.medium))
                .foregroundStyle(WardColor.ink)
                .padding(18)
                .frame(maxWidth: .infinity)
                .background(WardColor.fill, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .padding(.top, 24)
        } foot: {
            Toggle("I have saved it", isOn: $saved)
                .tint(WardColor.on)
                .foregroundStyle(WardColor.ink)
                .padding(.horizontal, 6)
                .frame(minHeight: 44)
            ShareLink(item: Self.sheet(code), subject: Text("Ward recovery code")) { Text("Print or save to Files") }
                .buttonStyle(WardButtonStyle(role: .plain))
            Button(copied ? "Copied for one minute" : "Copy") {
                WardClipboard.copy(code)
                copied = true
            }
            .buttonStyle(WardButtonStyle(role: .quiet))
            Button("Open my vault", action: onSaved)
                .buttonStyle(WardButtonStyle())
                .disabled(!saved)
        }
    }
}

// MARK: - A phone with a vault

@available(iOS 17.0, macOS 14.0, *)
struct WardUnlockView: View {
    @Bindable var session: VaultSessionLockController
    var phoneSync: VaultPhoneSync?
    var onForgot: () -> Void = {}
    @State private var showPassword = false
    @State private var askForgot = false
    @State private var password = ""

    var body: some View {
        if session.deviceUnlockIsOn { withDevice } else { withPassword }
    }

    /// Nothing is stored on this iPhone: the master password opens the vault each time.
    private var withPassword: some View {
        WardStep(title: "Ward is locked", detail: "Your master password opens it.", problem: session.lastError?.wardSentence) {
            if session.phase == .unlocking { WardWorkingLine() } else { WardTitleLine(teeth: password.count) }
        } foot: {
            WardField(label: "Master password", kind: .password, text: $password, busy: session.phase == .unlocking) {
                let typed = password
                password = ""
                Task { await session.enrolWithPassphrase(password: typed) }
            }
            Button("I forgot my master password") { askForgot = true }
                .buttonStyle(WardButtonStyle(role: .quiet))
        }
        .modifier(WardForgot(asked: $askForgot, words: phoneSync?.lastSyncWords ?? "", onForgot: onForgot))
    }

    private var withDevice: some View {
        // The system prompt offers the iPhone passcode when Face ID or Touch ID does not succeed.
        WardStep(title: "Ward is locked", detail: "Use \(session.biometryKind.systemName), or your iPhone passcode if it does not know you.",
                 problem: showPassword ? nil : session.lastError?.wardSentence) {
            WardTitleLine()
        } foot: {
            Button("Unlock with \(session.biometryKind.systemName)") {
                Task { await session.unlockWithBiometry(reason: WardConstants.unlockPrompt) }
            }
            .buttonStyle(WardButtonStyle())
            .disabled(session.phase == .unlocking)
            Button("Use master password") { showPassword = true }
                .buttonStyle(WardButtonStyle(role: .plain))
            Button("I forgot my master password") { askForgot = true }
                .buttonStyle(WardButtonStyle(role: .quiet))
        }
        .modifier(WardForgot(asked: $askForgot, words: phoneSync?.lastSyncWords ?? "", onForgot: onForgot))
        .sheet(isPresented: $showPassword) {
            WardReenrolView(session: session, detail: "Your master password opens it.")
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardForgot: ViewModifier {
    @Binding var asked: Bool
    let words: String
    let onForgot: () -> Void

    func body(content: Content) -> some View {
        content.confirmationDialog("Set a new master password", isPresented: $asked, titleVisibility: .visible) {
            Button("Remove the vault here and recover it", role: .destructive, action: onForgot)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("You need your recovery code and your Cloudflare account. Ward takes the vault off this iPhone and brings it back from your Cloudflare account with the new password. \(words)")
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct WardReenrolView: View {
    @Bindable var session: VaultSessionLockController
    var detail = "Face ID changed on this iPhone. Your master password turns it back on."
    @State private var password = ""

    private var busy: Bool { session.phase == .unlocking }

    var body: some View {
        WardStep(title: "Open your vault", detail: detail, problem: session.lastError?.wardSentence) {
            if busy { WardWorkingLine() } else { WardTitleLine(teeth: password.count) }
        } foot: {
            WardField(label: "Master password", kind: .password, text: $password, busy: busy) {
                let typed = password
                password = ""
                Task { await session.enrolWithPassphrase(password: typed) }
            }
        }
    }
}

extension String {
    var nonEmpty: String? { isEmpty ? nil : self }

    /// What Rust said, as a sentence.
    var wardSentence: String {
        guard let first else { return self }
        return first.uppercased() + dropFirst() + (hasSuffix(".") ? "" : ".")
    }
}
#endif
