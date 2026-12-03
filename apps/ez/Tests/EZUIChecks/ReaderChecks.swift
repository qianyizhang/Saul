import AppKit
import EZCore
import SaulTestSupport
import SwiftUI

@testable import EZApplication

@MainActor enum ReaderChecks {
    static func cases() -> [CheckCase] {
        let readerTabs = [true, false].map { minimum in
            CheckCase("reader tabs: scoped answer actions in \(minimum ? "Min Mode" : "Standard")") {
                directory in
                let model = fixtureModel(directory: directory)
                defer { model.shutdown() }
                model.minimumMode = minimum
                var entry = HistoryEntry(
                    mode: .ask, query: "Sample question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.response = "Sample answer"
                entry.status = "completed"
                model.showHistory([entry])
                model.lookup.selection = entry.id

                let probe = ReaderProbe()
                let host = NSHostingView(rootView: ReaderFixture(model: model, entry: entry, probe: probe))
                let window = NSWindow(
                    contentRect: NSRect(x: 150, y: 150, width: 440, height: 360),
                    styleMask: [.titled], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.contentView = host
                window.makeKeyAndOrderFront(nil)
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
        return readerTabs + [
            CheckCase("recently deleted: History confirms or cancels a recoverable bulk move") {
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
                await model.waitForHistory()
                NSApp.activate(ignoringOtherApps: true)
                window.makeKeyAndOrderFront(nil)
                try await Task.sleep(for: .milliseconds(200))
                // Delete on the displayed idle answer moves just that record, with no second click.
                try await click(window, at: NSPoint(x: 880, y: 494))
                try await expectMasked(entry, in: store)
                try expect(window.attachedSheet == nil, "Idle Delete opened a modal")
                let firstMask = try store.get(entry.recordID, visibility: .masked)?.maskedAt
                try await click(window, at: NSPoint(x: 110, y: 81))
                for _ in 0..<25 where window.attachedSheet == nil {
                    try await Task.sleep(for: .milliseconds(40))
                }
                guard let librarySheet = window.attachedSheet else {
                    throw CheckFailure("History did not open Recently deleted.")
                }
                try expect(librarySheet.frame.width < 800, "The History control opened the wrong sheet")
                try expect(try store.entry(other.recordID) != nil, "Opening Recently deleted masked history")
                librarySheet.makeKeyAndOrderFront(nil)
                try await Task.sleep(for: .milliseconds(240))
                try await click(librarySheet, at: NSPoint(x: 100, y: 68))
                try await click(librarySheet, at: NSPoint(x: 50, y: 31))
                // The confirmation button is gone after Cancel, so its old location cannot submit.
                try await click(librarySheet, at: NSPoint(x: 120, y: 31))
                try expect(try store.entry(other.recordID) != nil, "Cancel masked the visible record")
                try await click(librarySheet, at: NSPoint(x: 100, y: 68))
                try await click(librarySheet, at: NSPoint(x: 120, y: 31))
                try await expectMasked(other, in: store)
                try expectEqual(
                    try store.get(entry.recordID, visibility: .masked)?.maskedAt, firstMask,
                    "Bulk move changed the existing restore window")
            }
        ]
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
