import SwiftUI
import WardAppleGlue

@main
struct WardApp: App {
    @State private var assembly = WardVaultAssembly()

    var body: some Scene {
        WindowGroup {
            WardRootView(assembly: assembly)
        }
    }
}
