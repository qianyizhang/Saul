import AppKit
import CryptoKit
import EZAgent
import SaulTestSupport
import SwiftUI

@testable import EZApplication
@testable import EZFixtureSupport

/// Real SwiftUI row buttons, window-local mouse events, and no global input or personal data.
@main struct ClickTargetChecks {
    static var foreground: Bool { CommandLine.arguments.dropFirst().first == "--foreground" }

    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            var checks = cases()
            var arguments = Array(CommandLine.arguments.dropFirst())
            if foreground {
                arguments.removeFirst()
                checks += DraftKeyboardChecks.cases() + LookupChoiceChecks.cases() + ReaderChecks.cases()
            } else {
                checks += ReaderChecks.navigationChecks()
                print(
                    "Background UI checks only. Use make test-ui-foreground for native focus, panels and menus."
                )
            }
            exit(await CheckRunner.run(checks, arguments: arguments))
        }
        app.run()
    }

    @MainActor static func cases() -> [CheckCase] {
        var checks: [CheckCase] = []
        checks.append(
            CheckCase("icons: native and shared symbols resolve") { _ in
                for name in NativeSymbol.allCases.map(\.rawValue) + ControlSymbol.allCases.map(\.systemImage)
                {
                    try expect(
                        NSImage(systemSymbolName: name, accessibilityDescription: nil) != nil,
                        "Missing symbol \(name)")
                }
            })
        if foreground { checks += settingsChecks() }
        checks += rowChecks()
        if foreground { checks += editorChecks() }
        checks += draftChecks()
        return checks
    }

    @MainActor private static func settingsChecks() -> [CheckCase] {
        var checks: [CheckCase] = []
        checks.append(
            CheckCase("Settings: Add, discard and Save return to the list") { directory in
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                let initial = model.configuration.actions.count
                let host = ClickHost(SettingsView(model: model), width: 880, height: 720)
                defer { host.close() }
                try await host.ready()
                let leading = NSPoint(x: 60, y: 620)
                try await host.click(leading)
                try await host.click(leading)
                try await ReaderChecks.chooseAlertButton("Discard")
                try expectEqual(model.configuration.actions.count, initial, "Cancel wrote the Action")
                try await host.click(leading)
                try await host.click(NSPoint(x: 820, y: 620))
                try expectEqual(model.configuration.actions.count, initial + 1, "Save failed")
                try expect(!model.lookup.busy, "Settings submitted a lookup")
            })
        checks.append(
            CheckCase("Settings: toolbar and both modes retain the draft") { directory in
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                model.minimumMode = true
                model.settingsSection = .connections
                model.lookup.query = "Retain this draft"
                let host = ClickHost(SettingsView(model: model), width: 880, height: 720)
                defer { host.close() }
                try await host.ready()
                NSApp.activate(ignoringOtherApps: true)
                host.window.makeKeyAndOrderFront(nil)
                for _ in 0..<40 where !host.window.isKeyWindow || !NSApp.isActive { try await host.ready() }
                try expect(host.window.isKeyWindow && NSApp.isActive, "Settings did not receive focus")
                // With keyboard navigation on, the focus ring and Space target must follow the
                // selected tab, including when Settings opens directly on another section.
                @MainActor func checkFocus(at index: Int) throws {
                    guard NSApp.isFullKeyboardAccessEnabled else { return }
                    guard let focused = host.window.firstResponder as? NSView else {
                        throw CheckFailure("No focused control in Settings")
                    }
                    let target = NSPoint(x: 20 + 254 + 124 * index, y: 20 + 690)
                    let frame = focused.convert(focused.bounds, to: nil)
                    try expect(
                        frame.contains(target),
                        "Focus stayed at \(frame) after opening \(model.settingsSection.title)")
                }
                try checkFocus(at: 2)
                for (index, section) in SettingsSection.allCases.enumerated().reversed() {
                    try await host.click(NSPoint(x: 254 + 124 * index, y: 690))
                    try expectEqual(model.settingsSection, section, "Wrong toolbar destination")
                    try checkFocus(at: index)
                }
                try await host.click(NSPoint(x: 626, y: 690))
                if NSApp.isFullKeyboardAccessEnabled {
                    try host.pressSpace()
                    try await host.ready()
                    try expectEqual(
                        model.settingsSection, .preferences, "Space reactivated another destination")
                }
                for minimum in [false, true] {
                    try await host.click(NSPoint(x: 684, y: 552))
                    try expectEqual(model.minimumMode, minimum, "Min Mode switch failed")
                    try expectEqual(model.settingsSection, .preferences, "Mode changed the active section")
                    try expectEqual(model.lookup.query, "Retain this draft", "Mode changed the draft")
                }
            })
        checks.append(
            CheckCase("agent permissions: Done returns to the retained draft in one step") { directory in
                let home = URL(fileURLWithPath: "/tmp/ez-done-" + UUID().uuidString)
                defer { try? FileManager.default.removeItem(at: home) }
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                let access = AgentAccess(model: model, home: home) { _ in }
                model.agents = access
                access.pair(
                    "ez1.fixture."
                        + P256.Signing.PrivateKey().publicKey.x963Representation.base64EncodedString(),
                    allowDrafts: true)
                model.lookup.query = "Retain this draft"
                let host = ClickHost(ContentView(model: model, lookup: model.lookup), width: 990, height: 800)
                defer { host.close() }
                try await host.ready()
                model.openSettings(.preferences)
                let settings = try await host.sheet(on: host.window)
                try await host.click(NSPoint(x: 680, y: 383), in: settings)
                let manager = try await host.sheet(on: settings)
                try await ReaderChecks.chooseMenuItem("Run", in: manager, at: NSPoint(x: 116, y: 464))
                try expectEqual(
                    access.entries.first?.grants, AgentAccess.draftGrants, "Selecting a preset granted access"
                )
                // A permission change while a preset is pending invalidates the choice.
                access.toggle(access.entries[0], .library)
                try await host.ready()
                try await host.click(NSPoint(x: 205, y: 464), in: manager)
                try expectEqual(
                    access.entries[0].grants, AgentAccess.draftGrants.union([.library]),
                    "Stale preset applied")
                try await ReaderChecks.chooseMenuItem("Run", in: manager, at: NSPoint(x: 116, y: 464))
                try await host.click(NSPoint(x: 205, y: 464), in: manager)
                try expectEqual(
                    access.entries.first?.grants, PermissionPreset.run.grants, "Run preset not applied")
                try await host.click(NSPoint(x: 500, y: 586), in: manager)
                for _ in 0..<40 where model.showSettings || host.window.attachedSheet != nil {
                    try await host.ready()
                }
                try expect(
                    !model.showSettings && host.window.attachedSheet == nil, "Settings still blocks the agent"
                )
                try expectEqual(model.lookup.query, "Retain this draft", "Closing Settings changed the input")
                try expectEqual(
                    access.entries.first?.grants, PermissionPreset.run.grants, "Done changed access")
            })
        checks.append(
            CheckCase("agent permissions: lock focuses Read, pause preserves grants and Read clears children")
            { directory in
                let home = URL(fileURLWithPath: "/tmp/ez-grid-" + UUID().uuidString)
                defer { try? FileManager.default.removeItem(at: home) }
                let model = fixtureModel(directory: directory)
                defer { model.shutdown() }
                let access = AgentAccess(model: model, home: home) { _ in }
                defer { access.close() }
                let code =
                    "ez1.fixture."
                    + P256.Signing.PrivateKey().publicKey.x963Representation.base64EncodedString()
                access.pair(code, allowDrafts: true)
                try expect(access.listening, access.error ?? "No agent listener")
                let host = ClickHost(AgentManager(access: access, expanded: [code]), width: 550, height: 620)
                defer { host.close() }
                try await host.ready()
                // Library row in the expanded sheet. The lock must never opt the user in.
                let change = NSPoint(x: 350, y: 392)
                try await Task.sleep(for: .milliseconds(180))
                try await host.click(change)
                try await host.ready()
                try expectEqual(access.entries.first?.grants, AgentAccess.draftGrants, "Lock granted access")
                for type in [NSEvent.EventType.keyDown, .keyUp] {
                    guard
                        let event = NSEvent.keyEvent(
                            with: type, location: .zero, modifierFlags: [],
                            timestamp: ProcessInfo.processInfo.systemUptime,
                            windowNumber: host.window.windowNumber,
                            context: nil, characters: " ", charactersIgnoringModifiers: " ", isARepeat: false,
                            keyCode: 49)
                    else { throw CheckFailure("Cannot create Space key event") }
                    NSApp.postEvent(event, atStart: false)
                }
                let deadline = ContinuousClock.now + .seconds(1)
                while access.entries.first?.grants.contains(.library) == false
                    && ContinuousClock.now < deadline
                {
                    try await host.ready()
                }
                try await host.ready()
                try expectEqual(
                    access.entries.first?.grants, AgentAccess.draftGrants.union([.library]),
                    "Space did not toggle the required Read permission")
                try await host.click(change)
                let both = AgentAccess.draftGrants.union([.library, .organizeLibrary])
                try expectEqual(access.entries.first?.grants, both, "Organize not granted")
                let pause = NSPoint(x: 500, y: 540)
                try await host.click(pause)
                try expect(!access.listening, "Pause left access enabled")
                try await host.click(change)
                try expectEqual(access.entries.first?.grants, both, "Paused grants changed")
                try await host.click(pause)
                try expect(access.listening, "Resume did not restore access")
                try await host.click(NSPoint(x: 225, y: 392))
                try expectEqual(
                    access.entries.first?.grants, AgentAccess.draftGrants, "Read left Organize enabled")
            })
        return checks
    }

    @MainActor private static func rowChecks() -> [CheckCase] {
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
        return checks
    }

    @MainActor private static func editorChecks() -> [CheckCase] {
        var checks: [CheckCase] = []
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
        return checks
    }

    @MainActor private static func draftChecks() -> [CheckCase] {
        var checks: [CheckCase] = []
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
        if !ClickTargetChecks.foreground {
            window = BackgroundWindow(bounds: rect)
        } else {
            window =
                panel
                ? NSPanel(
                    contentRect: rect, styleMask: [.titled, .nonactivatingPanel], backing: .buffered,
                    defer: false
                )
                : NSWindow(
                    contentRect: rect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
        }
        window.isReleasedWhenClosed = false
        window.title = "EZ row regression"
        window.contentView = NSHostingView(rootView: view.frame(width: width, height: height).padding(20))
        if ClickTargetChecks.foreground {
            window.makeKeyAndOrderFront(nil)
        } else {
            window.orderBack(nil)
        }
    }

    func close() { window.close() }

    func ready() async throws {
        window.contentView?.layoutSubtreeIfNeeded()
        if !ClickTargetChecks.foreground {
            try await Task.sleep(for: .milliseconds(20))
            try expect(
                window.alphaValue == 0 && !window.isKeyWindow && window.ignoresMouseEvents,
                "Offscreen fixture presented a window")
            return
        }
        // Let SwiftUI commit layout before dispatching an AppKit event into the hosted view.
        try await Task.sleep(for: .milliseconds(50))
    }

    func sheet(on parent: NSWindow) async throws -> NSWindow {
        for _ in 0..<40 where parent.attachedSheet == nil { try await ready() }
        guard let sheet = parent.attachedSheet else { throw CheckFailure("Missing sheet on \(parent.title)") }
        try await Task.sleep(for: .milliseconds(300))
        sheet.makeKeyAndOrderFront(nil)
        return sheet
    }

    func pressSpace() throws {
        for type in [NSEvent.EventType.keyDown, .keyUp] {
            guard
                let event = NSEvent.keyEvent(
                    with: type, location: .zero, modifierFlags: [],
                    timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                    context: nil, characters: " ", charactersIgnoringModifiers: " ", isARepeat: false,
                    keyCode: 49)
            else { throw CheckFailure("Space event") }
            window.sendEvent(event)
        }
    }

    func click(_ point: NSPoint, in sheet: NSWindow? = nil) async throws {
        let window = sheet ?? self.window
        let point = sheet == nil ? NSPoint(x: point.x + 20, y: point.y + 20) : point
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
