import AuthenticationServices
import SwiftUI

/// Whether the system fills from Ward, read again each time the app comes to the front.
@available(iOS 17.0, macOS 14.0, *)
private struct WardAutoFillState: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase
    @Binding var enabled: Bool?

    func body(content: Content) -> some View {
        content.task(id: scenePhase) {
            guard scenePhase == .active else { return }
            enabled = await ASCredentialIdentityStore.shared.state().isEnabled
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardAutoFillSwitchOn: View {
    var body: some View {
        Button("Turn on AutoFill") { ASSettingsHelper.openCredentialProviderAppSettings { _ in } }
    }
}

/// On the vault until AutoFill is on or the person has said not now.
@available(iOS 17.0, macOS 14.0, *)
struct WardAutoFillOffer: View {
    @State private var enabled: Bool?
    @AppStorage("ward.autofill.offer.closed") private var closed = false

    var body: some View {
        Group {
            if enabled == false, !closed {
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Fill passwords in Safari and apps").font(.body.weight(.semibold))
                        Text("Switch Ward on once under AutoFill & Passwords.").font(.footnote).foregroundStyle(WardColor.ink2)
                        HStack(spacing: 24) {
                            WardAutoFillSwitchOn().font(.body.weight(.semibold))
                            Button("Not now") { closed = true }.foregroundStyle(WardColor.ink2)
                        }
                        .buttonStyle(.borderless)
                        .frame(minHeight: 44)
                    }
                    .padding(.top, 4)
                }
                .wardCard()
            } else {
                // Something must be there for the state to be read.
                Color.clear.frame(height: 0).listRowInsets(EdgeInsets()).listRowBackground(Color.clear).listRowSeparator(.hidden)
            }
        }
        .modifier(WardAutoFillState(enabled: $enabled))
    }
}

/// The AutoFill row of Settings.
@available(iOS 17.0, macOS 14.0, *)
struct WardAutoFillStatusView: View {
    @State private var enabled: Bool?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            LabeledContent("Fills in Safari and apps", value: enabled == nil ? "…" : enabled == true ? "On" : "Off")
            if enabled == false {
                WardAutoFillSwitchOn().buttonStyle(.borderless).font(.body.weight(.semibold)).frame(minHeight: 44)
            }
        }
        .modifier(WardAutoFillState(enabled: $enabled))
    }
}
