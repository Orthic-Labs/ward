#if canImport(SwiftUI) && !os(watchOS)
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Ward's look on Apple systems, from the approved identity (docs/plans/2026-12-29-audit/ward-identity.html).
@available(iOS 17.0, macOS 14.0, *)
enum WardColor {
    /// Behind lists.
    static let chrome = pair(0xEFEFEB, 0x0F0F10)
    /// A whole-screen sheet: the lock screen and the first screen.
    static let plane = pair(0xFDFDFB, 0x17171A)
    /// Cards on the chrome.
    static let card = pair(0xFFFFFF, 0x1D1D20)
    static let ink = pair(0x212522, 0xF2F0EC)
    static let ink2 = pair(0x515852, 0x969390)
    static let accent = pair(0x9A2463, 0xF27DB5)
    static let line = pair(0x212B23, 0xF2F0EC).opacity(0.1)
    static let fill = pair(0x231F1A, 0xF2F0EC).opacity(0.08)
    static let bad = pair(0xC4001A, 0xFF7A85)
    static let ok = pair(0x1E7F3C, 0x5BD07E)
    /// A switch that is on: apart from its white knob in both modes.
    static let on = pair(0x212522, 0x8A8782)

    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color {
        #if canImport(UIKit)
        return Color(uiColor: UIColor { UIColor(Color(hex: $0.userInterfaceStyle == .dark ? dark : light)) })
        #else
        return Color(nsColor: NSColor(name: nil) {
            NSColor(Color(hex: $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light))
        })
        #endif
    }
}

private extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255)
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension Font {
    /// The few large sentences: "Ward is locked".
    static let wardTitle = Font.custom("IowanOldStyle-Roman", size: 34, relativeTo: .largeTitle)
    static let wardLabel = Font.caption.weight(.semibold)
    static let wardCode = Font.system(.title3, design: .monospaced)
}

/// The mark: the W of two facing helmets.
struct WardMarkShape: Shape {
    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / 200
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.minX + x * scale, y: rect.minY + y * scale)
        }
        var path = Path()
        path.move(to: at(36, 44))
        for (x, y) in [(75, 57), (75, 83), (47, 73), (53, 89), (67, 94), (67, 111), (86, 124), (86, 66), (100, 71),
                       (114, 66), (114, 124), (133, 111), (133, 94), (147, 89), (153, 73), (125, 83), (125, 57),
                       (164, 44), (164, 122)] as [(CGFloat, CGFloat)] {
            path.addLine(to: at(x, y))
        }
        path.addQuadCurve(to: at(157, 135), control: at(164, 130))
        path.addLine(to: at(117, 162))
        path.addLine(to: at(100, 150))
        path.addLine(to: at(83, 162))
        path.addLine(to: at(43, 135))
        path.addQuadCurve(to: at(36, 122), control: at(36, 130))
        path.closeSubpath()
        return path
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct WardMark: View {
    var size: CGFloat = 64

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
            .fill(LinearGradient(colors: [Color(hex: 0x222327), Color(hex: 0x07080A)], startPoint: .top, endPoint: .bottom))
            .overlay { WardMarkShape().fill(.white) }
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct WardWordmark: View {
    var size: CGFloat = 40

    var body: some View {
        Text("WARD")
            .foregroundStyle(WardColor.ink)
            .font(.custom("DINCondensed-Bold", size: size, relativeTo: .largeTitle))
            .tracking(size * 0.01)
            .accessibilityLabel("Ward")
            .accessibilityAddTraits(.isHeader)
    }
}

/// What stands for a hidden secret: the ward line, the teeth of a key. Flat, it says that everything is locked; while a
/// password is typed it gets one tooth for each character.
struct WardLine: Shape {
    var teeth: Int?

    func path(in rect: CGRect) -> Path {
        var points: [CGPoint] = []
        let width: CGFloat
        let height: CGFloat = 16
        if let teeth {
            width = 200
            let depths: [CGFloat] = [9, 12, 7, 10, 12, 8, 11, 9]
            points = [CGPoint(x: 2, y: 4)]
            for tooth in 0..<min(max(teeth, 0), 16) {
                let start = 2 + CGFloat(tooth) * 12
                let depth = depths[tooth % depths.count]
                points += [CGPoint(x: start + 3, y: 4), CGPoint(x: start + 5, y: depth),
                           CGPoint(x: start + 9, y: depth), CGPoint(x: start + 11, y: 4)]
            }
            points.append(CGPoint(x: 198, y: 4))
        } else {
            width = 84
            points = [(2, 4), (8, 4), (11, 9), (19, 9), (22, 4), (27, 4), (30, 12), (38, 12), (41, 4), (46, 4), (49, 7),
                      (57, 7), (60, 4), (65, 4), (68, 10), (76, 10), (79, 4), (82, 4)].map { CGPoint(x: $0.0, y: $0.1) }
        }
        var path = Path()
        path.addLines(points.map {
            CGPoint(x: rect.minX + $0.x / width * rect.width, y: rect.minY + $0.y / height * rect.height)
        })
        return path
    }
}

/// The three buttons of a screen: one that goes on, others beside it, and a quiet one.
@available(iOS 17.0, macOS 14.0, *)
struct WardButtonStyle: ButtonStyle {
    enum Role { case go, plain, quiet }
    var role = Role.go
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(role == .go ? .semibold : .medium))
            .underline(role == .quiet)
            .multilineTextAlignment(.center)
            .foregroundStyle(role == .go ? WardColor.plane : WardColor.ink)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background {
                switch role {
                case .go: Capsule().fill(WardColor.ink)
                case .plain: Capsule().fill(WardColor.card).strokeBorder(WardColor.line)
                case .quiet: Color.clear
                }
            }
            .contentShape(Capsule())
            .opacity(isEnabled ? (configuration.isPressed ? 0.75 : 1) : 0.4)
    }
}

/// The square before an item: a letter on its own colour for a site, a sign for the rest.
@available(iOS 17.0, macOS 14.0, *)
struct WardTile: View {
    let title: String
    var symbol: String?
    var size: CGFloat = 32

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.3, style: .continuous)
            .fill(symbol == nil ? Color(hue: hue, saturation: 0.16, brightness: 0.95) : WardColor.fill)
            .overlay {
                if let symbol {
                    Image(systemName: symbol).font(.system(size: size * 0.45)).foregroundStyle(WardColor.ink)
                } else {
                    Text(title.prefix(1).uppercased())
                        .font(.system(size: size * 0.44, weight: .bold))
                        .foregroundStyle(Color(hex: 0x212522))
                }
            }
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }

    /// The same for the same title on every start.
    private var hue: Double {
        Double(title.lowercased().unicodeScalars.reduce(UInt32(7)) { ($0 &* 31 &+ $1.value) % 360 }) / 360
    }
}

/// One value of an item: its name, the value, and what can be done with it.
@available(iOS 17.0, macOS 14.0, *)
struct WardValueRow<Value: View, Actions: View>: View {
    let label: String
    @ViewBuilder var value: Value
    @ViewBuilder var actions: Actions

    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 3) {
                Text(label).font(.wardLabel).foregroundStyle(WardColor.ink2)
                value.font(.body).foregroundStyle(WardColor.ink)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            actions.buttonStyle(.borderless).font(.body.weight(.semibold)).tint(WardColor.ink)
        }
        .frame(minHeight: 44)
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension View {
    /// Lists and forms on Ward's chrome with white cards.
    func wardList() -> some View {
        scrollContentBackground(.hidden)
            .background(WardColor.chrome.ignoresSafeArea())
            .foregroundStyle(WardColor.ink)
            .tint(WardColor.accent)
    }

    func wardCard() -> some View {
        listRowBackground(WardColor.card).listRowSeparatorTint(WardColor.line)
    }
}
#endif
