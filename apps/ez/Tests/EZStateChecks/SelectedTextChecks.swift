import EZCore
import Foundation
import SaulNativeValues
import SaulTestSupport

@testable import EZApplication
@testable import EZFixtureSupport

@MainActor func selectedTextChecks() -> [CheckCase] {
    [
        stateCase("selected text preserves Unicode and waits for Send in a single-field action") { f in
            f.model.lookup.chooseAction(f.single.id)
            let text = "  café 中文 🧪\nsecond line + % &  "
            try f.model.lookup.prepareSelectedText(text)
            try expect(f.model.lookup.query == text, "Selection was trimmed or decoded")
            try expect(
                !f.model.lookup.busy && f.model.entries.isEmpty,
                "Selected text started or queued a request")
            try expect(try f.history.load().isEmpty, "Draft was saved as a request")
        },
        stateCase("selected text fills only the first field of a multi-input action") { f in
            f.model.lookup.chooseAction(f.multi.id)
            try f.model.lookup.prepareSelectedText("elicit")
            try expect(
                f.model.lookup.inputValues == ["fuzzy term": "elicit"], "Other action inputs were filled")
            try expect(
                f.model.lookup.currentPreset == f.alternate && !f.model.lookup.busy,
                "Action default changed or request sent")
            f.model.lookup.setInput("draw out", for: "fuzzy context")
            let snapshot = try f.multi.prepare(
                values: f.model.lookup.inputValues, preset: f.alternate,
                models: f.model.modelsForPreset(f.alternate),
                provider: .chatGPTPlan)
            try expect(snapshot.inputValues == f.model.lookup.inputValues, "Completed selection inputs lost")
        },
        stateCase("selected text refuses active work and preserves the entire draft") { f in
            f.model.lookup.chooseAction(f.multi.id)
            f.model.lookup.setInput("existing", for: "fuzzy term")
            f.model.lookup.setInput("context", for: "fuzzy context")
            f.model.lookup.chooseLookupPreset(f.alternate.id)
            let revision = f.model.lookup.draftRevision
            for blocked in ["draft", "settings"] {
                f.model.showSettings = blocked == "settings"
                let expected = blocked == "draft" ? "draft" : blocked == "settings" ? "Settings" : "already"
                try expectThrows(EZError.self, matching: { $0.message.contains(expected) }) {
                    try f.model.lookup.prepareSelectedText("replacement")
                }
                try expect(
                    f.model.lookup.inputValues == ["fuzzy term": "existing", "fuzzy context": "context"]
                        && f.model.lookup.currentPreset == f.alternate
                        && f.model.lookup.draftRevision == revision,
                    "Rejected selection changed the draft")
            }
        },
        stateCase("selected text preserves a Draw draft with only a format override") { f in
            var config = f.configuration
            config.addIllustration()
            try f.model.saveConfiguration(config)
            f.model.lookup.chooseAction(config.actions.first { $0.capability == .draw }?.id)
            f.model.lookup.chooseOutputFormat("gif")
            try expect(
                f.model.lookup.query.isEmpty && f.model.lookup.hasRetainedDraft, "Missing format-only draft")
            try expectThrows(EZError.self, matching: { $0.message.contains("draft") }) {
                try f.model.lookup.prepareSelectedText("Do not overwrite")
            }
            try expectEqual(f.model.lookup.outputFormat, "gif", "Services reset the output format")
            try expectEqual(f.model.lookup.query, "", "Services replaced a retained draft")
        },
        stateCase("selected text rejects empty and oversized input before clearing a saved selection") { f in
            let entry = try f.selectLookup()
            f.model.lookup.query = ""
            let revision = f.model.lookup.draftRevision
            for text in ["", " \n\t", String(repeating: "é", count: 8193)] {
                try expectThrows(EZError.self) { try f.model.lookup.prepareSelectedText(text) }
                try expect(
                    f.model.lookup.selection == entry.id && f.model.lookup.draftRevision == revision,
                    "Invalid selection cleared the workspace")
            }
            try f.model.lookup.prepareSelectedText(String(repeating: "é", count: 8192))
            try expect(
                f.model.lookup.query.utf8.count == 16_384 && f.model.lookup.selection == nil,
                "Boundary selection rejected or old answer stayed selected")
        },
        stateCase("selected text without actions preserves the workspace and reports configuration") { f in
            try f.model.saveConfiguration(Configuration())
            let revision = f.model.lookup.draftRevision
            try expectThrows(EZError.self, matching: { $0.message.contains("Settings → Actions") }) {
                try f.model.lookup.prepareSelectedText("word")
            }
            try expect(
                f.model.lookup.inputValues.isEmpty && f.model.lookup.draftRevision == revision,
                "Missing action changed the workspace")
        },
    ]
}
