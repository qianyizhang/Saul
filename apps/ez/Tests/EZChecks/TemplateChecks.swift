import SaulTestSupport

@testable import EZCore

@MainActor func templateChecks() -> [CheckCase] {
    [
        CheckCase("template: a shared copy of Lookup needs repair before preview or save") { _ in
            var config = Configuration.starters(model: "fixture", effort: "", fast: false)
            config.sharedPresetRevision = 1
            let original = config.actions.first { $0.name == "Lookup" }!
            var copy = original
            copy.id = .init()
            copy.sharedTarget = .model
            copy.name += " (Shared)"
            config.actions.append(copy)
            try expectThrows(EZError.self) { _ = try copy.validatedTemplate() }
            try expectThrows(EZError.self) { try config.validate() }
            copy.template = "Read {{text}}"
            try expectEqual(try copy.validatedTemplate().fields, ["text"], "Repaired preview")
            config.actions[config.actions.count - 1] = copy
            try config.validate()
            try expectEqual(
                try original.validatedTemplate().fields, ["fuzzy term", "fuzzy context"], "Changed original")
        },
        CheckCase("template: multiple named inputs keep first-use order and are each required") { _ in
            let template = try PromptTemplate(
                "Find {{fuzzy term}} for {{fuzzy context}}; correct {{fuzzy term}}.")
            try expectEqual(
                template.fields, ["fuzzy term", "fuzzy context"], "Field order or deduplication changed")
            try expectEqual(
                try template.render(["fuzzy term": "word", "fuzzy context": "sentence"]),
                "Find word for sentence; correct word.", "Named values were not assigned to the right fields")
            try expectThrows(EZError.self) { _ = try template.render(["fuzzy term": "word"]) }
            try expectThrows(EZError.self) { _ = try template.render(["fuzzy context": "sentence"]) }
        },
    ]
}
