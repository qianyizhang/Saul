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
            CheckCase("recently deleted: the History control opens a sheet without masking history") {
                directory in
                let store = try HistoryStore(directory: directory)
                var entry = HistoryEntry(
                    mode: .ask, query: "Visible question", model: "fixture", effort: "",
                    requestedServiceTier: nil)
                entry.status = "completed"
                try store.append(entry)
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
                try await click(window, at: NSPoint(x: 110, y: 81))
                for _ in 0..<25 where window.attachedSheet == nil {
                    try await Task.sleep(for: .milliseconds(40))
                }
                guard let librarySheet = window.attachedSheet else {
                    throw CheckFailure("History did not open Recently deleted.")
                }
                try expect(librarySheet.frame.width < 800, "The History control opened the wrong sheet")
                try expect(try store.entry(entry.recordID) != nil, "Opening Recently deleted masked history")
            }
        ]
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
            window.sendEvent(event)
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
