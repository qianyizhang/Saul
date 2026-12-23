import AppKit
import SaulTestSupport
import SwiftUI

@testable import EZApplication

/// Real SwiftUI row buttons, window-local mouse events, and no global input or personal data.
@main struct ClickTargetChecks {
    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            exit(
                await CheckRunner.run(
                    cases() + DraftKeyboardChecks.cases() + LookupChoiceChecks.cases() + ReaderChecks.cases())
            )
        }
        app.run()
    }

    @MainActor static func cases() -> [CheckCase] {
        var checks: [CheckCase] = []
        for selected in [false, true] {
            for title in ["Ask", "Dictionary"] {
                checks.append(
                    CheckCase("row clicks: \(title), selected=\(selected)") { _ in
                        var clicks = 0
                        let host = ClickHost(
                            FullRowButton {
                                clicks += 1
                            } label: {
                                Text(title).frame(maxWidth: .infinity, minHeight: 20, alignment: .leading)
                                    .padding(6)
                                    .background(selected ? AppStyle.accent.opacity(0.12) : .clear)
                            })
                        defer { host.close() }
                        try await host.ready()
                        // Text, empty trailing area (the reported Ask miss), padding, and all four corners.
                        for point in [
                            NSPoint(x: 18, y: 16), NSPoint(x: 120, y: 16),
                            NSPoint(x: 2, y: 16), NSPoint(x: 72, y: 2), NSPoint(x: 72, y: 30),
                            NSPoint(x: 2, y: 2), NSPoint(x: 143, y: 2),
                            NSPoint(x: 2, y: 30), NSPoint(x: 143, y: 30),
                        ] {
                            let before = clicks
                            try await host.click(point)
                            try expectEqual(clicks, before + 1, "Missed row point \(point)")
                        }
                        for point in [
                            NSPoint(x: -2, y: 16), NSPoint(x: 147, y: 16),
                            NSPoint(x: 72, y: -2), NSPoint(x: 72, y: 34),
                        ] {
                            let before = clicks
                            try await host.click(point)
                            try expectEqual(clicks, before, "Click leaked beyond the row")
                        }
                    })
            }
        }
        checks.append(
            CheckCase("row clicks: disabled row ignores label and blank-area clicks") { _ in
                var clicks = 0
                let host = ClickHost(
                    FullRowButton {
                        clicks += 1
                    } label: {
                        Text("Ask").frame(maxWidth: .infinity, minHeight: 20, alignment: .leading).padding(6)
                    }.disabled(true))
                defer { host.close() }
                try await host.ready()
                try await host.click(NSPoint(x: 18, y: 16))
                try await host.click(NSPoint(x: 120, y: 16))
                try expectEqual(clicks, 0, "Disabled row activated")
            })
        checks.append(
            CheckCase("row clicks: native keyboard shortcut activates once") { _ in
                var clicks = 0
                let host = ClickHost(
                    FullRowButton {
                        clicks += 1
                    } label: {
                        Text("Ask").frame(maxWidth: .infinity, minHeight: 20, alignment: .leading).padding(6)
                    }.keyboardShortcut(.defaultAction))
                defer { host.close() }
                try await host.ready()
                guard
                    let event = NSEvent.keyEvent(
                        with: .keyDown, location: .zero, modifierFlags: [],
                        timestamp: ProcessInfo.processInfo.systemUptime,
                        windowNumber: host.window.windowNumber,
                        context: nil, characters: "\r", charactersIgnoringModifiers: "\r", isARepeat: false,
                        keyCode: 36)
                else { throw CheckFailure("Cannot create Return key event") }
                try expect(
                    host.window.performKeyEquivalent(with: event), "Native button did not handle Return")
                try expectEqual(clicks, 1, "Keyboard activation missed or repeated")
            })
        checks.append(
            CheckCase(
                "settings selector: full field reaches the native menu and wheel skips unavailable choices"
            ) { _ in
                var selected = "Write"
                let host = ClickHost(
                    SelectorPicker(
                        "Capability",
                        options: [
                            .init(value: "Write", title: "Write"),
                            .init(value: "Unavailable", title: "Unavailable", enabled: false),
                            .init(value: "Draw", title: "Draw"),
                        ], selection: Binding(get: { selected }, set: { selected = $0 })),
                    width: 420)
                defer { host.close() }
                try await host.ready()
                guard let content = host.window.contentView,
                    let menu = content.hitTest(NSPoint(x: 180, y: 36)) as? NSPopUpButton
                else { throw CheckFailure("The selected value blocked the native menu") }
                for point in [NSPoint(x: 300, y: 23), NSPoint(x: 300, y: 49), NSPoint(x: 423, y: 36)] {
                    try expect(
                        content.hitTest(point) === menu, "Selector missed padding or chevron at \(point)")
                }
                guard
                    let wheel = CGEvent(
                        scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: -1, wheel2: 0,
                        wheel3: 0
                    ).flatMap({ NSEvent(cgEvent: $0) })
                else { throw CheckFailure("Cannot create wheel event") }
                menu.scrollWheel(with: wheel)
                try expectEqual(selected, "Draw", "Wheel failed to skip the disabled option")
            })
        checks.append(
            CheckCase("settings selector: an unavailable value stays visible without offering a change") {
                _ in
                let host = ClickHost(
                    SelectorPicker(
                        "Model", options: [.init(value: "old", title: "Old (unavailable)", enabled: false)],
                        selection: .constant("old")), width: 420)
                defer { host.close() }
                try await host.ready()
                // A disabled control need not participate in hit testing.
                @MainActor func selector(in view: NSView) -> NSPopUpButton? {
                    if let menu = view as? NSPopUpButton { return menu }
                    return view.subviews.lazy.compactMap { selector(in: $0) }.first
                }
                guard let content = host.window.contentView, let menu = selector(in: content)
                else { throw CheckFailure("Missing model selector") }
                try expectEqual(menu.titleOfSelectedItem, "Old (unavailable)", "Lost the saved value")
                try expect(!menu.isEnabled, "Menu has no available choices")
                try expectEqual(menu.toolTip, "Model · Old (unavailable)", "Offered scrolling while disabled")
            })
        checks.append(
            CheckCase("settings fields: clicking the padded edge focuses the native editor") { _ in
                let host = ClickHost(
                    VStack(spacing: 0) {
                        SettingsTextField(label: "Name", text: .constant("Dictionary"))
                        SettingsTextEditor(label: "Prompt", text: .constant("Define it"), height: 20)
                    }, width: 420, height: 64, panel: true)
                defer { host.close() }
                try await host.ready()
                host.window.makeFirstResponder(nil)
                try await host.ready()
                for (y, text) in [(48, "Dictionary"), (16, "Define it"), (48, "Dictionary")] {
                    try await host.click(NSPoint(x: 127, y: y))
                    let deadline = ContinuousClock.now + .seconds(1)
                    while (host.window.firstResponder as? NSTextView)?.string != text {
                        guard ContinuousClock.now < deadline else {
                            throw CheckFailure("Clicking the padded edge did not focus \(text)")
                        }
                        try await Task.sleep(for: .milliseconds(20))
                    }
                }
            })
        for compact in [false, true] {
            checks.append(
                CheckCase("draft input: expand and collapse a long \(compact ? "panel" : "notebook") draft") {
                    directory in
                    let model = fixtureModel(directory: directory)
                    defer { model.shutdown() }
                    let text = String(repeating: "Article paragraph.\n", count: 220) + "End of text 😀"
                    model.lookup.query = text
                    var height: CGFloat = 0
                    let inputs = ActionInputs(model: model, lookup: model.lookup, compact: compact)
                        .background(
                            GeometryReader { proxy in
                                Color.clear.onChange(of: proxy.size.height, initial: true) { _, next in
                                    height = next
                                }
                            })
                    let host = ClickHost(inputs, width: 390, height: 300, panel: compact)
                    defer { host.close() }
                    try await host.ready()
                    let original = height
                    try await host.click(.init(x: 364, y: (300 + height) / 2 - 10))
                    try expect(height > original, "Expand did not grow the input")
                    try expectEqual(model.lookup.query, text, "Expanded draft truncated")
                    try await host.click(.init(x: 364, y: (300 + height) / 2 - 10))
                    try expectEqual(height, original, "Collapse did not shrink the input")
                    try expectEqual(model.lookup.query, text, "Collapsed draft truncated")
                    try expect(!model.lookup.busy, "Draft inspection started a request")
                })
        }
        return checks
    }
}

@MainActor private final class ClickHost {
    let window: NSWindow

    init(_ view: some View, width: CGFloat = 145, height: CGFloat = 32, panel: Bool = false) {
        let rect = NSRect(x: 100, y: 100, width: width + 40, height: height + 40)
        // Text focus needs a key window even when another app is active.
        window =
            panel
            ? NSPanel(
                contentRect: rect, styleMask: [.titled, .nonactivatingPanel], backing: .buffered, defer: false
            )
            : NSWindow(contentRect: rect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.title = "EZ row regression"
        window.contentView = NSHostingView(rootView: view.frame(width: width, height: height).padding(20))
        window.makeKeyAndOrderFront(nil)
    }

    func close() { window.close() }

    func ready() async throws {
        window.contentView?.layoutSubtreeIfNeeded()
        // Let SwiftUI commit layout before dispatching an AppKit event into the hosted view.
        try await Task.sleep(for: .milliseconds(50))
    }

    func click(_ point: NSPoint) async throws {
        let point = NSPoint(x: point.x + 20, y: point.y + 20)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            guard
                let event = NSEvent.mouseEvent(
                    with: type, location: point, modifierFlags: [],
                    timestamp: ProcessInfo.processInfo.systemUptime,
                    windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1,
                    pressure: 1)
            else { throw CheckFailure("Cannot create click event") }
            window.sendEvent(event)
        }
        try await ready()
    }
}
