#if canImport(UIKit) && !os(watchOS)
import SwiftUI
import UIKit

/// What must hold for the whole window, sheets and dialogs included: a cover over everything while the app is not in
/// front, and word of each touch and each typed character, so that the idle lock does not close on someone at work.
@available(iOS 17.0, *)
struct WardWindowGuard<Cover: View>: UIViewRepresentable {
    let covered: Bool
    let used: () -> Void
    @ViewBuilder let cover: () -> Cover

    func makeUIView(context: Context) -> Anchor { Anchor() }

    func updateUIView(_ anchor: Anchor, context: Context) {
        anchor.used = used
        anchor.setCover(covered ? { UIHostingController(rootView: AnyView(cover())) } : nil)
    }

    static func dismantleUIView(_ anchor: Anchor, coordinator: ()) {
        anchor.setCover(nil)
        anchor.stopWatching()
    }

    final class Anchor: UIView, UIGestureRecognizerDelegate {
        var used: () -> Void = {}
        private var makeCover: (() -> UIViewController)?
        private var coverWindow: UIWindow?
        private weak var watched: UIWindow?
        private lazy var touches: TouchWatcher = {
            let watcher = TouchWatcher(target: nil, action: nil)
            watcher.touched = { [weak self] in self?.used() }
            watcher.cancelsTouchesInView = false
            watcher.delaysTouchesEnded = false
            watcher.delegate = self
            return watcher
        }()

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window !== watched else { return }
            stopWatching()
            guard let window else { return }
            watched = window
            window.addGestureRecognizer(touches)
            for name in [UITextField.textDidChangeNotification, UITextView.textDidChangeNotification] {
                NotificationCenter.default.addObserver(self, selector: #selector(typed), name: name, object: nil)
            }
            show()
        }

        func setCover(_ make: (() -> UIViewController)?) {
            makeCover = make
            show()
        }

        func stopWatching() {
            watched?.removeGestureRecognizer(touches)
            watched = nil
            NotificationCenter.default.removeObserver(self)
        }

        @objc private func typed() { used() }

        private func show() {
            guard let makeCover else {
                coverWindow?.isHidden = true
                coverWindow = nil
                return
            }
            guard coverWindow == nil, let scene = window?.windowScene else { return }
            let over = UIWindow(windowScene: scene)
            over.windowLevel = .alert + 1
            over.rootViewController = makeCover()
            // Shown, not made key: the keyboard and the field being typed in keep their place underneath.
            over.isHidden = false
            coverWindow = over
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                               shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }

    /// Sees each touch and never takes one.
    final class TouchWatcher: UIGestureRecognizer {
        var touched: () -> Void = {}

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
            touched()
            state = .failed
        }
    }
}
#endif
