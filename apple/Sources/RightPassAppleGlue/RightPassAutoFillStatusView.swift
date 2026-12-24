import AuthenticationServices
import SwiftUI

/// This shell reports the OS switch only. It does not enrol, create or unlock a vault.
public struct RightPassAutoFillStatusView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var enabled: Bool?

    public init() {}

    public var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label("RightPass AutoFill", systemImage: "key.fill")
                .font(.title2.bold())
                .accessibilityAddTraits(.isHeader)
            Text(status)
            #if os(iOS)
            Text("To change it, open Settings and search for AutoFill & Passwords.")
            #else
            Text("To change it, open System Settings and search for Password AutoFill.")
            #endif
            Text("The system setting does not enrol a vault. This app cannot set up AutoFill on its own yet.")
                .foregroundStyle(.secondary)
        }
        .padding(24)
        .frame(maxWidth: 460, alignment: .leading)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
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
