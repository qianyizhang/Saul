import AppKit
import SaulTestSupport
import SwiftUI

@testable import EZApplication
@testable import EZFixtureSupport

@MainActor enum LookupChoiceChecks {
    static func cases() -> [CheckCase] {
        let chooserCases = [false, true].map { panel in
            CheckCase("lookup chooser: search, selection and focus in a \(panel ? "panel" : "window")") { _ in
                var selected = "current"
                let host = ChoiceCheckWindow(panel: panel, delay: panel ? .zero : .milliseconds(400)) {
                    selected = $0
                }
                defer { host.close() }

                let anchor = try await host.open()
                let search = try await host.searchField()
                try host.key(6, "z", in: search.window)
                try host.key(6, "z", in: search.window)
                try expectEqual(search.stringValue, "zz", "Typing did not reach chooser search")
                try host.key(36, "\r", in: search.window)
                try expectEqual(selected, "current", "Return in empty results committed a choice")
                try expect(ChoiceAnchor.hasOpenChooser, "Empty results dismissed the chooser")
                try host.key(53, "\u{1b}", in: search.window)
                try await host.expectDismissal(after: "Escape", returningFocusTo: anchor)

                try host.key(36, "\r", in: host.window)
                let reopened = try await host.searchField()
                try expectEqual(reopened.stringValue, "", "Reopening retained the last search")
                try host.key(125, "\u{f701}", in: reopened.window)
                try host.key(36, "\r", in: reopened.window)
                try expectEqual(selected, "valid", "Keyboard did not skip the disabled row")
                try await host.expectDismissal(after: "Selection", returningFocusTo: anchor)

                selected = "current"
                guard
                    let wheel = CGEvent(
                        scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: -1, wheel2: 0,
                        wheel3: 0
                    ).flatMap({ NSEvent(cgEvent: $0) })
                else { throw CheckFailure("Cannot create wheel event") }
                anchor.scrollWheel(with: wheel)
                try expectEqual(selected, "valid", "Wheel did not step past the disabled row")
            }
        }
        return chooserCases
            + [false, true].map { panel in
                CheckCase(
                    "lookup chooser: real \(panel ? "Quick Lookup" : "Notebook") opens and restores focus"
                ) {
                    directory in
                    let model = fixtureModel(directory: directory)
                    let controller = QuickLookupController(model: model)
                    guard
                        let action = model.configuration.actions.first(where: {
                            (try? $0.validatedTemplate().fields) == ["text"]
                        })
                    else { throw CheckFailure("Missing text Action") }
                    try model.lookup.prepareAgentDraft(
                        action: action, presetID: nil, values: ["text": "Article for review"], replace: false)
                    defer {
                        controller.shutdown()
                        model.shutdown()
                    }
                    let window: NSWindow
                    if panel {
                        controller.show()
                        guard let quickLookup = NSApp.windows.first(where: { $0.title == "EZ Quick Lookup" })
                        else { throw CheckFailure("Quick Lookup did not open its panel") }
                        window = quickLookup
                    } else {
                        window = NSWindow(
                            contentRect: NSRect(x: 100, y: 200, width: 960, height: 700),
                            styleMask: [.titled],
                            backing: .buffered, defer: false)
                        window.isReleasedWhenClosed = false
                        window.contentView = NSHostingView(
                            rootView: ContentView(model: model, lookup: model.lookup))
                        window.makeKeyAndOrderFront(nil)
                    }
                    let host = ChoiceCheckWindow(window: window)
                    defer { host.close() }
                    try await host.expectDraft("Article for review")
                    let anchor = try await host.open()
                    let search = try await host.searchField()
                    try host.key(12, "q", in: search.window)
                    try expectEqual(
                        search.stringValue, "q", "The focused search field did not receive typing")
                    try host.key(53, "\u{1b}", in: search.window)
                    try await host.expectDismissal(after: "Escape", returningFocusTo: anchor)
                    try host.key(36, "\r", in: window)
                    let reopened = try await host.searchField()
                    try expectEqual(reopened.stringValue, "", "Reopened chooser retained an old search")
                    try host.key(53, "\u{1b}", in: reopened.window)
                    try await host.expectDismissal(after: "Second Escape", returningFocusTo: anchor)
                }
            }
    }
}

@MainActor private final class ChoiceCheckWindow {
    let window: NSWindow
    private var showing: Task<Void, Never>?

    init(window: NSWindow) { self.window = window }

    init(panel: Bool, delay: Duration, choose: @escaping (String) -> Void) {
        let frame = NSRect(x: 100, y: 300, width: 420, height: 120)
        window =
            panel
            ? NSPanel(
                contentRect: frame, styleMask: [.titled, .nonactivatingPanel], backing: .buffered,
                defer: false)
            : NSWindow(contentRect: frame, styleMask: [.titled], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = NSHostingView(
            rootView: HStack(spacing: 8) {
                LookupChoiceButton(
                    role: "Action",
                    options: [
                        LookupChoice(id: "current", name: "Keep this action"),
                        LookupChoice(
                            id: "disabled", name: "Unavailable action", unavailable: "Not supported"),
                        LookupChoice(
                            id: "valid", name: "A long alternative action name, fully available when searched"
                        ),
                    ], selection: "current", choose: choose
                ).frame(maxWidth: .infinity)
                LookupChoiceButton(
                    role: "Run with", options: [LookupChoice(id: "preset", name: "Everyday", badge: "Fast")],
                    selection: "preset", choose: choose
                ).frame(maxWidth: .infinity)
            }.frame(height: AppStyle.rowHeight).padding(14))
        if delay == .zero {
            window.makeKeyAndOrderFront(nil)
        } else {
            showing = Task {
                do { try await Task.sleep(for: delay) } catch { return }
                window.makeKeyAndOrderFront(nil)
            }
        }
    }

    func close() {
        showing?.cancel()
        ChoiceAnchor.dismissChooser(in: window)
        window.close()
    }

    func expectDraft(_ text: String) async throws {
        _ = try await waitFor("The prepared draft is not visible in the lookup editor") {
            self.descendants(of: self.window.contentView).first {
                ($0 as? NSTextView)?.string == text || ($0 as? NSTextField)?.stringValue == text
            }
        }
    }
    func open() async throws -> ChoiceAnchor {
        let anchors = try await waitFor("The chooser host did not finish presenting its controls") {
            guard self.window.isVisible else { return nil as [ChoiceAnchor]? }
            self.window.contentView?.layoutSubtreeIfNeeded()
            let anchors = self.descendants(of: self.window.contentView).compactMap { $0 as? ChoiceAnchor }
            return anchors.count == 2 && anchors.allSatisfy { $0.isEnabled && !$0.bounds.isEmpty }
                ? anchors : nil
        }
        try expectEqual(
            anchors[0].frame.size, anchors[1].frame.size, "Choice buttons have different hit targets")
        guard let anchor = anchors.first(where: { $0.accessibilityLabel() == "Action" }) else {
            throw CheckFailure("The Action chooser was not hosted")
        }
        let point = anchor.convert(
            NSPoint(x: anchor.bounds.maxX - 3, y: anchor.bounds.midY), to: anchor.superview)
        try expect(anchor.hitTest(point) === anchor, "The padded edge is outside the anchor's hit target")
        anchor.performClick(nil)
        return anchor
    }

    func searchField() async throws -> NSSearchField {
        try await waitFor("The chooser did not present a focused search field") {
            guard ChoiceAnchor.hasOpenChooser else { return nil }
            let windows =
                [NSApp.keyWindow].compactMap { $0 } + (self.window.childWindows ?? []) + NSApp.windows
            return windows.lazy.filter(\.isVisible)
                .flatMap({ self.descendants(of: $0.contentView) }).compactMap({ $0 as? NSSearchField })
                .first { $0.placeholderString == "Search actions" && $0.currentEditor() != nil }
        }
    }

    func key(
        _ code: UInt16, _ characters: String, in destination: NSWindow?, flags: NSEvent.ModifierFlags = []
    ) throws {
        guard let destination,
            let event = NSEvent.keyEvent(
                with: .keyDown, location: .zero, modifierFlags: flags,
                timestamp: ProcessInfo.processInfo.systemUptime,
                windowNumber: destination.windowNumber, context: nil, characters: characters,
                charactersIgnoringModifiers: characters, isARepeat: false, keyCode: code)
        else { throw CheckFailure("Cannot create chooser key event") }
        destination.sendEvent(event)
    }

    func expectDismissal(after action: String, returningFocusTo anchor: ChoiceAnchor) async throws {
        // The chooser restores focus in AppKit's close callback.
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(2)
        while window.isVisible && (ChoiceAnchor.hasOpenChooser || window.firstResponder !== anchor)
            && clock.now < deadline
        {
            try await Task.sleep(for: .milliseconds(20))
        }
        try expect(window.isVisible, "\(action) closed the host window")
        try expect(!ChoiceAnchor.hasOpenChooser, "\(action) did not close the chooser")
        try expect(window.firstResponder === anchor, "\(action) did not restore anchor focus")
    }

    private func waitFor<Value>(_ failure: String, _ resolve: () -> Value?) async throws -> Value {
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(2)
        repeat {
            if let value = resolve() { return value }
            try await Task.sleep(for: .milliseconds(20))
        } while clock.now < deadline
        throw CheckFailure(failure)
    }

    private func descendants(of root: NSView?) -> [NSView] {
        guard let root else { return [] }
        return [root] + root.subviews.flatMap { descendants(of: $0) }
    }
}
