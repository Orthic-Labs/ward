import AuthenticationServices
import SwiftUI

/// Reports the iOS/macOS AutoFill Credential Provider switch state.
public struct WardAutoFillStatusView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var enabled: Bool?

    public init() {}

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Ward AutoFill", systemImage: "key.fill")
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            Text(status)
                .font(.subheadline)
            #if os(iOS)
            Text("Enable Ward in Settings → General → AutoFill & Passwords to fill logins and passkeys in Safari and apps.")
                .font(.footnote)
                .foregroundStyle(WardColor.ink2)
            #else
            Text("Enable Ward in System Settings → General → AutoFill & Passwords.")
                .font(.footnote)
                .foregroundStyle(WardColor.ink2)
            #endif
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task {
            let current = await isProviderEnabled()
            guard !Task.isCancelled else { return }
            enabled = current
        }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            let current = await isProviderEnabled()
            guard !Task.isCancelled else { return }
            enabled = current
        }
    }

    private var status: String {
        switch enabled {
        case .some(true): return "Enabled in system settings."
        case .some(false): return "Not enabled in system settings."
        case .none: return "Checking system settings…"
        }
    }

    private func isProviderEnabled() async -> Bool {
        await withCheckedContinuation { continuation in
            ASCredentialIdentityStore.shared.getState { state in
                continuation.resume(returning: state.isEnabled)
            }
        }
    }
}
