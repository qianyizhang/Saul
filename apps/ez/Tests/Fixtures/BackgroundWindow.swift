import AppKit

// SwiftUI needs an ordered window to deliver synthetic clicks and settle some layouts.
// Keep it out of the user's input path, including when the test app becomes active.
@MainActor final class BackgroundWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    init(bounds: NSRect) {
        super.init(contentRect: bounds, styleMask: .borderless, backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        alphaValue = 0
        ignoresMouseEvents = true
        collectionBehavior = [.transient, .ignoresCycle]
    }
}
