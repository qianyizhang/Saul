import EZCore
import Foundation
import SaulNativeValues
import SaulTestSupport

@testable import EZApplication
@testable import EZFixtureSupport

@MainActor func quickLookupStateChecks() -> [CheckCase] {
    [
        stateCase("Default Settings destination and empty form guidance") { f in
            try expectEqual(f.model.settingsSection, .actions, "Settings default")
            let lookup = f.model.lookup
            lookup.chooseAction(f.single.id)
            try expect(
                lookup.visibleRequestIssue == nil && !lookup.canSend,
                "Empty draft showed guidance or allowed Run")
            lookup.chooseLookupPreset(f.alternate.id)
            try expect(lookup.visibleRequestIssue == nil, "Choosing a preset showed a premature warning")
            lookup.query = "A"
            lookup.query = ""
            try expect(lookup.visibleRequestIssue != nil && !lookup.canSend, "Clearing input lost guidance")
        },
        CheckCase("Quick Lookup sizing: measured reflow, user resizing and display changes") { _ in
            let display = CGRect(x: -1200, y: 25, width: 1200, height: 900)
            let frame = CGRect(x: -800, y: 160, width: 600, height: 650)
            let reader = QuickLookupLayout(height: 480, readerHeight: 300, showsInputs: false)
            let resized = QuickLookupLayout(height: 650, readerHeight: 470, showsInputs: false)
            try expectEqual(reader, resized, "Reader height fed back into controls")
            let id = UUID()
            let fitted = QuickLookupLayout(
                height: 480, readerHeight: 300, showsInputs: false, settledAnswer: id, contentHeight: 112)
            let short = fitted.resolve(current: frame, display: display, previous: reader)
            try expectEqual(short.frame.height, 348, "Short answer kept long viewport")
            try expectEqual(short.frame.maxY, frame.maxY, "Fitting moved the top edge")
            try expectEqual(
                fitted.resolve(current: frame, display: display, previous: reader, manuallyResized: true)
                    .frame, frame, "Settling reset user sizing")
            try expectEqual(
                fitted.resolve(current: frame, display: display, previous: fitted).frame, frame,
                "Reflow reset manual height")
            let steady = resized.resolve(current: frame, display: display, previous: reader)
            try expectEqual(steady.frame, frame, "Reflow reset the user's frame")
            let warning = QuickLookupLayout(height: 650, readerHeight: 60, showsInputs: false)
            let grown = warning.resolve(current: frame, display: display, previous: reader)
            try expectEqual(grown.frame.height, grown.minimum.height, "Warning consumed the answer")
            try expectEqual(grown.frame.maxY, frame.maxY, "Resizing moved the top edge")
            let draft = QuickLookupLayout(height: 230, readerHeight: nil, showsInputs: true)
            let reset = draft.resolve(current: grown.frame, display: display, previous: warning)
            try expectEqual(reset.frame.height, reset.minimum.height, "Draft retained reader height")
            let small = CGRect(x: 50, y: -400, width: 500, height: 320)
            let limited = warning.resolve(current: frame, display: small, previous: reader)
            try expectEqual(limited.frame, small, "Panel escaped the available screen")
            try expectEqual(limited.minimum.height, small.height, "Unreachable minimum on small display")
            let opened = reader.resolve(current: frame, display: display, previous: nil, center: true)
            try expectEqual(opened.frame.midX, display.midX, "Reopened on the wrong display")
            try expectEqual(opened.frame.midY, display.midY, "Initial reader was not centered")
        },
        stateCase("Undo New restores the last draft once without sending or reviving stale input") { f in
            let lookup = f.model.lookup
            lookup.chooseAction(f.single.id)
            lookup.query = "An unsent question"
            lookup.chooseLookupPreset(f.alternate.id)
            lookup.performLookupCommand(.newLookup)
            let resetRevision = lookup.draftRevision
            try expect(lookup.canUndoNewQuery && !lookup.hasRetainedDraft, "No recovery for New")
            lookup.undoNewQuery()
            try expect(
                lookup.draftRevision > resetRevision && !lookup.canUndoNewQuery, "Stale draft identity")
            try expectEqual(lookup.currentPreset, f.alternate, "Preset override lost")
            try expectEqual(lookup.query, "An unsent question", "Draft text lost")
            try expect(!lookup.busy && f.model.history.entries.isEmpty, "Undo submitted a request")
            lookup.newQuery()
            lookup.query = "Newer edit"
            lookup.query = ""
            lookup.undoNewQuery()
            try expect(!lookup.canUndoNewQuery && lookup.query.isEmpty, "Undo overwrote later editing")
            lookup.query = "Before selection"
            lookup.newQuery()
            lookup.fillQuickLookupSelection("New selection")
            lookup.undoNewQuery()
            try expectEqual(lookup.query, "New selection", "Undo overwrote autofill")
        },
        stateCase("fresh invocation clears previous context and keeps history and action") { f in
            let entry = try f.selectLookup()
            f.model.lookup.chooseLookupPreset(f.alternate.id)
            let action = f.model.lookup.selectedActionID
            f.model.lookup.newQuery()
            f.model.lookup.fillQuickLookupSelection(nil)
            try expect(
                f.model.lookup.inputValues.isEmpty && f.model.lookup.selection == nil, "Old context survived")
            try expect(
                f.model.lookup.selectedActionID == action && f.model.lookup.overridePresetID == nil,
                "Action reset failed")
            try expect(f.model.history.entries.map(\.id) == [entry.id], "History was lost")
        },
        stateCase("selection autofill preserves Unicode fills one field and never sends") { f in
            f.model.lookup.chooseAction(f.multi.id)
            let text = "  café 中文 🧪\nsecond line  "
            f.model.lookup.fillQuickLookupSelection(text)
            try expect(
                f.model.lookup.inputValues == ["fuzzy term": text], "Selection or remaining fields changed")
            try expect(
                !f.model.lookup.busy && f.model.history.entries.isEmpty,
                "Autofill submitted")
            try expect(try f.history.load().isEmpty, "Autofill persisted a request")
        },
        stateCase("selection autofill leaves empty input for unavailable invalid or oversized selections") {
            f in
            for text in [nil, "", " \n\t", String(repeating: "é", count: 8193)] {
                f.model.lookup.newQuery()
                f.model.lookup.fillQuickLookupSelection(text)
                try expect(f.model.lookup.inputValues.isEmpty, "Invalid selection filled the draft")
            }
            f.model.lookup.fillQuickLookupSelection(String(repeating: "é", count: 8192))
            try expect(f.model.lookup.query.utf8.count == 16_384, "Boundary selection was rejected")
        },
        stateCase("late autofill preserves a preset-only lookup draft") { f in
            f.model.lookup.chooseAction(f.single.id)
            f.model.lookup.chooseLookupPreset(f.alternate.id)
            try expect(
                f.model.lookup.query.isEmpty && f.model.lookup.hasRetainedDraft, "Missing preset-only draft")
            f.model.lookup.fillQuickLookupSelection("Captured before the preset changed")
            try expectEqual(f.model.lookup.query, "", "Late capture filled the edited draft")
            try expectEqual(
                f.model.lookup.currentPreset, f.alternate, "Late capture lost the preset override")
        },
        stateCase("late autofill preserves typing and active work") { f in
            for blocked in ["typing", "settings", "answer"] {
                f.model.showSettings = blocked == "settings"
                f.model.lookup.selection = blocked == "answer" ? UUID() : nil
                f.model.lookup.query = blocked == "typing" ? "new typing" : ""
                let before = f.model.lookup.inputValues
                f.model.lookup.fillQuickLookupSelection("late result")
                try expect(f.model.lookup.inputValues == before, "Late capture replaced \(blocked)")
            }
        },
    ]
}
