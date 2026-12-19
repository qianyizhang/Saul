import Foundation
import SaulTestSupport

@testable import EZCore

@MainActor func recipeHistoryChecks() -> [CheckCase] {
    [
        CheckCase("pronunciation: only untouched starter prompts upgrade, never frozen history") { _ in
            let starters = Configuration.starters(model: "fixture", effort: "", fast: false)
            var old = starters
            old.actions[0].systemPrompt = QueryMode.dictionary.instruction
            old.actions[2].systemPrompt = QueryMode.ask.instruction
            old.actions[3].systemPrompt =
                "Identify the intended term from the candidate and context. Correct any confusion with a related term."
            var customized = old
            customized.actions[0].systemPrompt += " Answer in Chinese."
            customized.actions[2].template = "Help with {{text}}"
            customized.actions[3].template += " Extra context."
            let saved = customized
            customized.updateStarterPrompts()
            try expectEqual(customized, saved, "Modified prompts or input templates were overwritten")
            old.updateStarterPrompts()
            try expectEqual(old, starters, "Existing split prompts did not upgrade")
            old.actions[0].systemPrompt = ""
            old.actions[0].template = QueryMode.dictionary.instruction + "\n\n{{text}}"
            old.updateStarterPrompts()
            old.updateStarterPrompts()
            try expectEqual(old, starters, "Combined Dictionary upgrade was not stable")
            for index in [0, 2, 3] {
                try expect(
                    starters.actions[index].systemPrompt.contains("**ephemeral** /ɪˈfɛmərəl/"),
                    "Missing pronunciation format")
            }
            let legacy = HistoryEntry(
                mode: .dictionary, query: "test", model: "fixture", effort: "",
                requestedServiceTier: nil)
            try expectEqual(
                ResponsesRequest.body(entry: legacy)["instructions"] as? String,
                QueryMode.dictionary.instruction, "Legacy request adopted new instructions")
        },
        CheckCase("action history: compiled request and immutable snapshots") { directory in
            let f = RecipeFixture()
            let option = f.option
            let preset = f.preset
            var action = f.action
            action.systemPrompt = "Identify the best matching term."

            let entry = try action.prepare(
                values: ["fuzzy term": "elicit", "fuzzy context": "draw out"], preset: preset,
                models: [option], provider: .chatGPTPlan)
            let body = ResponsesRequest.body(entry: entry)
            let input = body["input"] as? [[String: String]]
            try expect(
                input?.first?["content"] == "Find elicit for draw out; correct elicit.",
                "Wrong compiled payload")
            try expectEqual(body["instructions"] as? String, action.systemPrompt, "Wrong system prompt")
            try expect(
                body["model"] as? String == "fixture" && body["service_tier"] as? String == "priority",
                "Wrong preset sent")
            try expect(
                body["store"] as? Bool == false && body["stream"] as? Bool == true, "Plan contract lost")
            let store = try HistoryStore(directory: directory.appendingPathComponent("action-history"))
            try store.append(entry)
            var edited = action
            edited.template = "New {{text}}"
            try ConfigurationStore(directory: directory).save(
                Configuration(presets: [preset], actions: [edited]))
            let entries = try store.load()
            try expectEqual(entries.count, 1, "Saved action history did not reload")
            let reloaded = entries[0]
            try expect(
                reloaded.actionSnapshot == action && reloaded.presetSnapshot == preset,
                "Historical snapshot changed")
            try expect(
                reloaded.inputValues == entry.inputValues && reloaded.query == entry.query,
                "Historical fields lost")
            try expect(
                reloaded.actionName == "Lookup" && reloaded.displayQuery == "elicit · draw out",
                "History display lost user inputs")
            try expect(reloaded.markdown.contains(entry.query), "Export must contain exact compiled prompt")
            try expect(reloaded.markdown.contains(action.systemPrompt), "Export lost system prompt")

        },
        CheckCase("action history: starter prompts and follow-up instructions stay out of user input") { _ in
            let f = RecipeFixture()
            var config = Configuration.starters(model: f.preset.model, effort: "", fast: false)
            let dictionary = config.actions[0]
            config.actions[0].systemPrompt = ""
            config.actions[0].template = dictionary.systemPrompt + "\n\n" + dictionary.template
            config.actions[1].systemPrompt = ""
            config.actions[1].template = "Custom edit {{text}}"
            let custom = config.actions[1]
            config.updateStarterPrompts()
            try expectEqual(config.actions[0], dictionary, "Existing starter did not adopt the split")
            try expectEqual(config.actions[1], custom, "Edited action changed")
            var entry = try dictionary.prepare(
                values: ["text": "gradient"], preset: config.presets[0],
                models: [f.option], provider: .chatGPTPlan)
            try expectEqual(entry.query, "gradient", "Starter sent instructions as user text")
            try expectEqual(entry.instructions, dictionary.systemPrompt, "Starter instructions lost")
            entry.response = "A rate of change."
            entry.status = "completed"
            let followUp = try FollowUp(entry).prepare(
                "An example?", models: [f.option], provider: .chatGPTPlan)
            try expectEqual(
                followUp.query,
                "gradient\n\n--- Previous answer ---\nA rate of change.\n\n--- Follow-up question ---\nAn example?",
                "Follow-up input mixed in instructions or lost the exchange")
            try expectEqual(
                followUp.instructions, followUp.actionSnapshot?.systemPrompt, "Reuse lost instructions")
        },
        CheckCase("action history: legacy history retains request and display semantics") { _ in
            let decoder = JSONDecoder()
            let old = try decoder.decode(
                HistoryEntry.self,
                from: Data(
                    #"{"id":"00000000-0000-0000-0000-000000000001","createdAt":0,"mode":"Ask","query":"old query","response":"old response","model":"fixture","effort":"low","status":"completed","schemaVersion":1}"#
                        .utf8))
            try expect(
                old.actionSnapshot == nil && old.displayQuery == "old query",
                "Legacy history no longer readable")
            try expect(
                ResponsesRequest.body(entry: old)["instructions"] as? String
                    == QueryMode.ask.instruction,
                "Legacy request semantics changed")
        },
    ]
}
