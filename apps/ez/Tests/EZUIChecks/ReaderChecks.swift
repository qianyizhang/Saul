import AppKit
import EZCore
import SaulTestSupport
import SwiftUI

@testable import EZApplication
@testable import EZFixtureSupport

@MainActor enum ReaderChecks {
    static func navigationChecks() -> [CheckCase] {
        [true, false].map { minimum in
            CheckCase("reader navigation: scoped answer actions in \(minimum ? "Min Mode" : "Standard")") {
                directory in
                let model = fixtureModel(directory: directory)
                defer { model.shutdown() }
                model.minimumMode = minimum
                var entry = HistoryEntry(
                    mode: .ask, query: "Sample question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.response = "Sample answer"
                entry.status = "completed"
                model.history.show([entry])
                model.lookup.selection = entry.id

                let probe = ReaderProbe()
                let host = NSHostingView(rootView: ReaderFixture(model: model, entry: entry, probe: probe))
                let frame = NSRect(x: 150, y: 150, width: 440, height: 360)
                let window =
                    ClickTargetChecks.foreground
                    ? NSWindow(contentRect: frame, styleMask: [.titled], backing: .buffered, defer: false)
                    : BackgroundWindow(bounds: frame)
                window.isReleasedWhenClosed = false
                window.contentView = host
                if ClickTargetChecks.foreground {
                    window.makeKeyAndOrderFront(nil)
                } else {
                    window.orderBack(nil)
                }
                defer { window.close() }

                try await rendered(host)
                try expect(probe.actionsVisible, "Answer did not mount its actions")
                for page in [AttemptReaderPage.details, .inspect, .answer] {
                    probe.page = page
                    try await rendered(host)
                    try expectEqual(
                        probe.actionsVisible, page == .answer, "Actions leaked onto \(page.rawValue)")
                }
            }
        }
    }

    static func cases() -> [CheckCase] {
        let bulkMove = [true, false].map { accept in
            CheckCase(
                "recently deleted: History can \(accept ? "confirm" : "cancel") a recoverable bulk move"
            ) {
                directory in
                let store = try HistoryStore(directory: directory)
                var entry = HistoryEntry(
                    mode: .ask, query: "Visible question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.status = "completed"
                try store.append(entry)
                var other = HistoryEntry(
                    mode: .ask, query: "Another visible question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                other.status = "completed"
                try store.append(other)
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                await model.refreshHistory()?.value
                let host = NSHostingView(
                    rootView: ContentView(model: model, lookup: model.lookup).frame(width: 960, height: 700))
                let window = NSWindow(
                    contentRect: NSRect(x: 50, y: 50, width: 960, height: 700),
                    styleMask: [.titled], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.contentView = host
                window.makeKeyAndOrderFront(nil)
                defer { window.close() }
                try await rendered(host)
                try expect(model.canMaintainLibrary, "Fixture cannot maintain its library")
                model.lookup.selection = entry.id
                await model.history.waitForPreparation()
                try await focus(window)
                try await Task.sleep(for: .milliseconds(200))
                // The answer menu moves just the displayed idle record, with no confirmation.
                try await chooseMenuItem("Delete", in: window, at: NSPoint(x: 880, y: 567))
                try await expectMasked(entry, in: store)
                try expect(window.attachedSheet == nil, "Idle Delete opened a modal")
                let firstMask = try store.get(entry.recordID, visibility: .masked)?.maskedAt
                window.makeKeyAndOrderFront(nil)
                try await click(window, at: NSPoint(x: 30, y: 26))
                for _ in 0..<25 where window.attachedSheet == nil {
                    try await Task.sleep(for: .milliseconds(40))
                }
                guard let librarySheet = window.attachedSheet else {
                    throw CheckFailure("History did not open Recently deleted.")
                }
                try expect(librarySheet.frame.width < 800, "The History control opened the wrong sheet")
                try expect(try store.get(other.recordID) != nil, "Opening Recently deleted masked history")
                try await Task.sleep(for: .milliseconds(240))
                try await focus(librarySheet)
                try await click(librarySheet, at: NSPoint(x: 100, y: 68))
                try await chooseAlertButton(accept ? "Move all" : "Cancel")
                if accept {
                    try await expectMasked(other, in: store)
                } else {
                    try expect(try store.get(other.recordID) != nil, "Cancel masked the visible record")
                }
                try expectEqual(
                    try store.get(entry.recordID, visibility: .masked)?.maskedAt, firstMask,
                    "Bulk move changed the existing restore window")
                // Finish the native sheet transition before the next case opens its own alert.
                if window.attachedSheet === librarySheet {
                    window.endSheet(librarySheet)
                }
                for _ in 0..<50 where librarySheet.isVisible {
                    try await Task.sleep(for: .milliseconds(20))
                }
                try expect(!librarySheet.isVisible, "Recently deleted did not close")
            }
        }
        return navigationChecks() + bulkMove + [
            CheckCase("history keyboard: Delete edits search and advances through focused rows") {
                directory in
                let store = try HistoryStore(directory: directory)
                var entry = HistoryEntry(
                    mode: .ask, query: "First question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.status = "completed"
                try store.append(entry)
                var second = entry
                second.id = UUID()
                second.query = "Second question"
                second.createdAt.addTimeInterval(1)
                try store.append(second)
                var oldest = entry
                oldest.id = UUID()
                oldest.query = "Older question"
                oldest.createdAt.addTimeInterval(-1)
                try store.append(oldest)
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                model.minimumMode = true
                model.search = "q"
                await model.refreshHistory()?.value
                let host = NSHostingView(
                    rootView: ContentView(model: model, lookup: model.lookup).frame(width: 960, height: 700))
                let window = NSWindow(
                    contentRect: NSRect(x: 50, y: 50, width: 960, height: 700),
                    styleMask: [.titled], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.contentView = host
                defer { window.close() }
                try await rendered(host)
                try await focus(window)
                let row = NSPoint(x: 90, y: 549)
                try await click(window, at: row)
                try expectEqual(model.lookup.selection, second.id, "Click did not select the first row")
                try await click(window, at: NSPoint(x: 100, y: 636))
                guard let editor = window.firstResponder as? NSTextView else {
                    throw CheckFailure("History search did not receive focus")
                }
                editor.setSelectedRange(NSRange(location: 1, length: 0))
                try pressKey(window, code: 51, characters: "\u{7F}")
                try await rendered(host)
                try expectEqual(model.search, "", "Delete missed the search field")
                try expect(try store.get(second.recordID) != nil, "Editing search removed history")
                try await click(window, at: row)
                try pressKey(window, code: 125, characters: "\u{F701}", flags: [.function, .numericPad])
                try await rendered(host)
                try expectEqual(model.lookup.selection, entry.id, "Down did not select the next row")
                try pressKey(window, code: 51, characters: "\u{7F}")
                try await expectMasked(entry, in: store)
                try expect(
                    try store.get(second.recordID) != nil, "Delete removed the previously clicked row")
                try expect(window.attachedSheet == nil, "Deleting an idle row asked for confirmation")
                for next in [oldest, second] {
                    try await rendered(host)
                    try expectEqual(model.lookup.selection, next.id, "Wrong neighbor after Delete")
                    await model.history.waitForSelection()
                    try expectEqual(
                        model.lookup.selectedEntry?.id, next.id, "Reader did not follow selection")
                    try pressKey(window, code: 51, characters: "\u{7F}", repeating: true)
                    try await rendered(host)
                    await model.waitForPersistence()
                    try expectEqual(model.lookup.selection, next.id, "Holding Delete removed another row")
                    try pressKey(window, code: 51, characters: "\u{7F}")
                    try await expectMasked(next, in: store)
                }
                try await rendered(host)
                try expect(
                    model.history.entries.isEmpty && model.lookup.selection == nil,
                    "Empty list kept a selection")
            },
            CheckCase("pronunciation: Quick Lookup wraps the whole answer above Copy") { directory in
                let model = fixtureModel(directory: directory)
                defer { model.shutdown() }
                model.initializeStarterPreset()
                model.minimumMode = true
                var entry = HistoryEntry(
                    mode: .ask, query: "Serendipity", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.status = "completed"
                entry.response = """
                    **Serendipity** /ˌsɛrənˈdɪpəti/ means finding something valuable unexpectedly, like \
                    finding a favorite book while looking for something else.

                    Try **look up** /lʊk ʌp/ in a dictionary or compare the word **chance** /tʃæns/ with another definition.
                    """
                model.history.show([entry])
                model.lookup.selection = entry.id
                let controller = QuickLookupController(model: model)
                defer { controller.shutdown() }
                controller.show()
                guard
                    let window = NSApp.windows.first(where: { $0.title == "EZ Quick Lookup" && $0.isVisible }
                    ),
                    let host = window.contentView
                else { throw CheckFailure("Quick Lookup did not open") }
                try await rendered(host)

                @MainActor func answerView(in view: NSView) -> AnswerTextView? {
                    if let answer = view as? AnswerTextView { return answer }
                    return view.subviews.lazy.compactMap { answerView(in: $0) }.first
                }
                @MainActor func checkReader() throws {
                    guard let answer = answerView(in: host), let container = answer.textContainer,
                        let manager = answer.layoutManager,
                        let viewport = answer.enclosingScrollView?.contentSize
                    else { throw CheckFailure("Missing Quick Lookup pronunciation text") }
                    manager.ensureLayout(for: container)
                    try expectEqual(
                        answer.bounds.width, viewport.width, "Answer did not fill the scroll view")
                    try expectEqual(
                        container.size.width, answer.bounds.width, "Text wrapped to a stale width")
                    try expect(
                        manager.usedRect(for: container).maxY <= answer.bounds.height, "Text spills into Copy"
                    )
                    try expect(
                        viewport.height >= QuickLookupLayout.minimumReaderHeight,
                        "Reader squeezed to \(viewport.height)")
                    let buttons = answer.subviews.compactMap { $0 as? NSButton }
                    var markers = 0
                    answer.textStorage?.enumerateAttribute(
                        .attachment, in: NSRange(location: 0, length: answer.string.utf16.count)
                    ) { value, range, _ in
                        guard value != nil else { return }
                        let glyph = manager.glyphIndexForCharacter(at: range.location)
                        guard glyph > 0 else { return }
                        let line = manager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: nil)
                        let wordLine = manager.lineFragmentRect(forGlyphAt: glyph - 1, effectiveRange: nil)
                        let rect = manager.boundingRect(
                            forGlyphRange: NSRange(location: glyph, length: 1), in: container)
                        let center = NSPoint(
                            x: rect.midX + answer.textContainerOrigin.x,
                            y: rect.midY + answer.textContainerOrigin.y)
                        if line == wordLine && buttons.contains(where: { $0.frame.contains(center) }) {
                            markers += 1
                        }
                    }
                    try expectEqual(markers, 3, "A speaker separated from its word or hit target")
                }

                let minimum = window.contentMinSize
                try expectEqual(minimum.width, QuickLookupLayout.minimumWidth, "Panel lost its minimum size")
                for width in [QuickLookupLayout.defaultWidth, minimum.width, 640, minimum.width] {
                    window.setContentSize(NSSize(width: width, height: minimum.height))
                    try await rendered(host)
                    try checkReader()
                }

                let draft = String(repeating: "a longer follow-up question ", count: 96)
                model.lookup.followUpDrafts[entry.id] = draft
                try await rendered(host)
                let withDraft = window.contentMinSize.height
                try expect(withDraft > minimum.height, "Multiline draft was not measured")
                try checkReader()
                model.error = String(
                    repeating: "Choose another preset before sending your request. ", count: 10)
                try await rendered(host)
                try expect(window.contentMinSize.height > withDraft, "Wrapped warning was not measured")
                try checkReader()
                model.error = nil
                model.lookup.followUpDrafts[entry.id] = ""
                try await rendered(host)
                try expectEqual(window.contentMinSize, minimum, "Old measurements survived cleared controls")

                entry.id = UUID()
                window.setContentSize(NSSize(width: minimum.width, height: minimum.height + 100))
                try await rendered(host)
                try expect(window.frame.height > minimum.height + 75, "Reflow lost the user’s frame")
                entry.response = "Short answer."
                model.history.show([entry])
                model.lookup.selection = entry.id
                try await rendered(host)
                try expect(
                    abs(window.contentRect(forFrameRect: window.frame).height - window.contentMinSize.height)
                        < 2,
                    "A short answer did not fit the measured viewport")
                entry.id = UUID()
                entry.sourceID = "browser-fixture"
                model.history.show([entry])
                model.lookup.selection = entry.id
                try await rendered(host)
                try expect(window.contentMinSize.height < minimum.height, "Hidden follow-up reserved space")
            },
            CheckCase("pronunciation: inline buttons play their own terms in both accents") { _ in
                let answer = AnswerDocument(
                    "📚 **serendipity** /ˌsɛrənˈdɪpəti/ means finding something by chance. Try **look up** /lʊk ʌp/.",
                    pronunciation: .english)
                var requests: [String] = []
                let host = NSHostingView(
                    rootView: InteractiveAnswer(document: answer) { requests.append("\($0) \($1)") }.frame(
                        width: 250))
                let window = NSWindow(
                    contentRect: NSRect(x: 150, y: 150, width: 250, height: 180),
                    styleMask: [.titled], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.contentView = host
                window.makeKeyAndOrderFront(nil)
                defer { window.close() }
                NSApp.activate(ignoringOtherApps: true)
                try await rendered(host)
                @MainActor func buttons(_ view: NSView) -> [NSButton] {
                    if let button = view as? NSButton { return [button] }
                    return view.subviews.flatMap { buttons($0) }
                }
                let speakers = buttons(host)
                try expectEqual(speakers.map(\.title), ["serendipity", "look up"], "Wrong speaker labels")
                try expect(requests.isEmpty, "Opening an answer started playback")
                guard let view = speakers.first?.superview as? AnswerTextView else {
                    throw CheckFailure("Missing pronunciation text")
                }
                let board = NSPasteboard.withUniqueName()
                defer { board.releaseGlobally() }
                let displayed = view.string as NSString
                let last = displayed.range(of: "\u{fffc}", options: .backwards)
                try expect(last.location != NSNotFound, "Missing speaker attachment")
                for (range, expected) in [
                    (NSRange(location: 0, length: displayed.length), String(answer.content.characters)),
                    (last, " /lʊk ʌp/"),
                    (displayed.range(of: "look up"), "look up"),
                ] {
                    view.setSelectedRange(range)
                    try expect(
                        view.writeSelection(to: board, types: view.writablePasteboardTypes), "Copy failed")
                    try expectEqual(
                        board.string(forType: .string), expected, "Incorrect plain text selection")
                    let rich = board.data(forType: .rtf).flatMap {
                        NSAttributedString(rtf: $0, documentAttributes: nil)
                    }
                    try expectEqual(rich?.string, expected, "Incorrect rich text selection")
                }
                view.setSelectedRange(NSRange(location: 0, length: 0))
                for button in speakers {
                    let point = button.convert(NSPoint(x: button.bounds.midX, y: button.bounds.midY), to: nil)
                    try expect(host.bounds.contains(host.convert(point, from: nil)), "Button clipped")
                    try await click(window, at: point)
                }
                speakers[0].menu?.performActionForItem(at: 0)
                try expectEqual(
                    requests, ["serendipity en-US", "look up en-US", "serendipity en-GB"],
                    "Playback missed the word or accent")
            },
            CheckCase("reader toolbar: rejected clipboard writes preserve row height") { _ in
                var writes: [String] = []
                let label = "Copy answer"
                let host = NSHostingView(
                    rootView: HStack {
                        Text("Answer")
                        Spacer()
                        CopyButton(
                            text: "Synthetic answer", title: label, iconOnly: false,
                            write: {
                                writes.append($0)
                                return false
                            }
                        )
                        .frame(width: 120)
                    }
                    .padding(10)
                    .frame(width: 320)
                )
                let window = NSWindow(
                    contentRect: NSRect(x: 120, y: 120, width: 320, height: 80),
                    styleMask: [.titled], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.contentView = host
                window.makeKeyAndOrderFront(nil)
                defer { window.close() }
                try await rendered(host)
                let before = host.fittingSize.height
                NSApp.activate(ignoringOtherApps: true)
                window.makeKeyAndOrderFront(nil)
                try await Task.sleep(for: .milliseconds(200))
                try await click(window, at: NSPoint(x: 250, y: host.bounds.midY))
                try expectEqual(
                    writes, ["Synthetic answer"], "The Copy button did not attempt the clipboard write")
                try await rendered(host)
                try expectEqual(host.fittingSize.height, before, "Copy failure expanded the toolbar row")
            },
        ]
    }

    // The first click on an inactive test window can activate it without
    // reaching its target, especially after the sheet presentation animation.
    private static func focus(_ window: NSWindow) async throws {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        let deadline = ContinuousClock.now + .seconds(2)
        while !window.isKeyWindow || !NSApp.isActive {
            guard ContinuousClock.now < deadline else {
                throw CheckFailure("Test window did not receive focus")
            }
            try await Task.sleep(for: .milliseconds(20))
        }
    }

    private static func pressKey(
        _ window: NSWindow, code: UInt16, characters: String, flags: NSEvent.ModifierFlags = [],
        repeating: Bool = false
    ) throws {
        guard
            let event = NSEvent.keyEvent(
                with: .keyDown, location: .zero, modifierFlags: flags,
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, characters: characters, charactersIgnoringModifiers: characters,
                isARepeat: repeating, keyCode: code)
        else { throw CheckFailure("Cannot create History key event") }
        NSApp.postEvent(event, atStart: false)
    }

    static func chooseMenuItem(_ title: String, in window: NSWindow, at point: NSPoint) async throws {
        let observer = MenuSelection(title: title)
        NotificationCenter.default.addObserver(
            observer, selector: #selector(MenuSelection.menuOpened),
            name: NSMenu.didBeginTrackingNotification, object: nil)
        defer { NotificationCenter.default.removeObserver(observer) }
        try await click(window, at: point)
    }

    static func chooseAlertButton(_ title: String) async throws {
        func findButton(in view: NSView) -> NSButton? {
            if let button = view as? NSButton, button.title == title { return button }
            return view.subviews.lazy.compactMap { findButton(in: $0) }.first
        }
        for _ in 0..<50 {
            for window in NSApp.windows where window.isVisible {
                if let content = window.contentView, let button = findButton(in: content) {
                    NotificationCenter.default.post(
                        name: NSApplication.didBecomeActiveNotification, object: nil)
                    button.performClick(nil)
                    try await Task.sleep(for: .milliseconds(180))
                    return
                }
            }
            try await Task.sleep(for: .milliseconds(40))
        }
        func buttons(in view: NSView) -> [String] {
            if let button = view as? NSButton { return [button.title] }
            return view.subviews.flatMap { buttons(in: $0) }
        }
        let labels = NSApp.windows.filter(\.isVisible).compactMap(\.contentView).flatMap { buttons(in: $0) }
        throw CheckFailure("Could not find the native alert button: \(title) in \(labels)")
    }

    private static func expectMasked(_ entry: HistoryEntry, in store: HistoryStore) async throws {
        for _ in 0..<50 {
            if try store.get(entry.recordID, visibility: .masked) != nil { return }
            try await Task.sleep(for: .milliseconds(40))
        }
        throw CheckFailure("Expected restorable entry: \(entry.displayQuery)")
    }

    private static func rendered(_ view: NSView) async throws {
        view.layoutSubtreeIfNeeded()
        try await Task.sleep(for: .milliseconds(50))
    }

    private static func click(_ window: NSWindow, at point: NSPoint) async throws {
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            guard
                let event = NSEvent.mouseEvent(
                    with: type, location: point, modifierFlags: [],
                    timestamp: ProcessInfo.processInfo.systemUptime,
                    windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1,
                    pressure: 1)
            else { throw CheckFailure("Cannot create click event") }
            // Standard native buttons track these events on the application run loop.
            NSApp.postEvent(event, atStart: false)
            try await Task.sleep(for: .milliseconds(40))
        }
        try await Task.sleep(for: .milliseconds(180))
    }
}

@MainActor private final class MenuSelection: NSObject {
    let title: String

    init(title: String) { self.title = title }

    @objc func menuOpened(_ notification: Notification) {
        guard let menu = notification.object as? NSMenu,
            let index = menu.items.firstIndex(where: { $0.title == title })
        else { return }
        DispatchQueue.main.async {
            menu.cancelTrackingWithoutAnimation()
            menu.performActionForItem(at: index)
        }
    }
}

private final class ReaderProbe: ObservableObject {
    @Published var page = AttemptReaderPage.answer
    var actionsVisible = false
}

private struct ReaderFixture: View {
    @ObservedObject var model: AppModel
    let entry: HistoryEntry
    @ObservedObject var probe: ReaderProbe

    var body: some View {
        ScrollView {
            AttemptReaderView(model: model, lookup: model.lookup, entry: entry, page: $probe.page) {
                Text("Answer action")
                    .onAppear { probe.actionsVisible = true }
                    .onDisappear { probe.actionsVisible = false }
            }.padding()
        }
    }
}
