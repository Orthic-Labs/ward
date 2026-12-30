#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import RightKitVaultProvider
import SwiftUI

/// Turning Face ID or Touch ID on and off. It is never on by itself.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
private final class WardDeviceUnlockChoice {
    private(set) var busy = false
    private(set) var problem: String?

    func set(_ on: Bool, session: VaultSessionLockController) {
        guard !busy else { return }
        busy = true
        problem = nil
        let name = session.biometryKind.systemName
        Task {
            defer { busy = false }
            do {
                if on {
                    try await session.turnOnDeviceUnlock(reason: "Open Ward with \(name)")
                } else {
                    try await session.turnOffDeviceUnlock()
                }
            } catch ProviderError.userCancelled {
            } catch {
                problem = on ? "\(name) was not turned on. Try again." : "\(name) could not be turned off. Try again."
            }
        }
    }
}

/// Over the items until it is on or the person has said not now.
@available(iOS 17.0, macOS 14.0, *)
struct WardDeviceUnlockOffer: View {
    let session: VaultSessionLockController
    @State private var choice = WardDeviceUnlockChoice()
    @AppStorage("ward.deviceUnlock.offer.closed") private var closed = false

    private var name: String { session.biometryKind.systemName }

    var body: some View {
        if !session.deviceUnlockIsOn, !closed {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Open Ward with \(name)?").font(.body.weight(.semibold))
                    Text("Without it you type your master password each time, also when Ward fills in Safari and apps.")
                        .font(.footnote)
                        .foregroundStyle(WardColor.ink2)
                    if let problem = choice.problem { Text(problem).font(.footnote).foregroundStyle(WardColor.bad) }
                    HStack(spacing: 24) {
                        Button("Turn on \(name)") { choice.set(true, session: session) }.font(.body.weight(.semibold))
                        Button("Not now") { closed = true }.foregroundStyle(WardColor.ink2)
                    }
                    .buttonStyle(.borderless)
                    .frame(minHeight: 44)
                    .disabled(choice.busy)
                }
                .padding(.top, 4)
            }
            .wardCard()
        }
    }
}

/// The switch in Settings.
@available(iOS 17.0, macOS 14.0, *)
struct WardDeviceUnlockSection: View {
    let session: VaultSessionLockController
    @State private var choice = WardDeviceUnlockChoice()

    var body: some View {
        Section {
            Toggle("Open with \(session.biometryKind.systemName)", isOn: Binding(
                get: { session.deviceUnlockIsOn }, set: { choice.set($0, session: session) }))
                .tint(WardColor.on)
                .disabled(choice.busy)
        } footer: {
            VStack(alignment: .leading, spacing: 4) {
                if let problem = choice.problem { Text(problem).foregroundStyle(WardColor.bad) }
                Text(session.deviceUnlockIsOn
                    ? "Your iPhone passcode opens Ward too. Your master password always works."
                    : "Your master password opens Ward, and Ward asks for it when it fills in Safari and apps.")
            }
        }
    }
}
#endif
