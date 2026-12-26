import EZCheckSupport
import Foundation
import SaulNativeValues
import SaulTestSupport

@testable import EZCore

@MainActor func searchImageChecks() -> [CheckCase] {
    [
        CheckCase("search: required tool, search completion, citations and follow-up survive history") {
            directory in
            var config = Configuration.starters(model: "fixture", effort: "low", fast: false)
            for index in config.presets.indices where config.presets[index].model.isEmpty {
                config.presets[index].model =
                    config.presets[index].capability == .draw ? "gpt-image-2.6-flare" : "gpt-test"
            }
            let action = config.actions.first { $0.webSearch }!
            let preset = config.presets.first { $0.id == action.presetID }!
            var entry = try action.prepare(
                values: ["Question": "Recent news?"], preset: preset, models: [], provider: .openAIAPI)
            entry.connectionSnapshot = ConnectionDefinition.defaults[1]
            let fixture = HTTPFixture { request in
                guard
                    let body = try JSONSerialization.jsonObject(with: requestData(request)) as? [String: Any]
                else { throw CheckFailure("No request body") }
                try expectEqual(body["tool_choice"] as? String, "required", "Search was optional")
                try expectEqual(
                    (body["tools"] as? [[String: String]])?.first?["type"], "web_search", "Wrong tool")
                return HTTPReply(searchEvents)
            }
            defer { fixture.close() }
            var activity: [ResponseActivity] = []
            let response = try await credentialText(
                directory: directory, http: fixture, entry: entry
            ) {
                activity.append($0.activity)
            }
            try expect(activity.contains(.searching), "Search progress missing")
            try expect(
                response.webSearchCompleted && response.citations.count == 1,
                "Search or citations not recorded")
            entry.response = response.text
            entry.citations = response.citations
            entry.webSearchCompleted = response.webSearchCompleted
            entry.status = "completed"
            let history = try HistoryStore(directory: directory)
            try history.append(entry)
            let saved = try history.load()[0]
            try expectEqual(
                saved.citedResponse, "😀 [News](https://example.com/news)", "Unicode citation shifted")
            let followUp = try FollowUp(saved).prepare(
                "What changed?", models: [], provider: .openAIAPI)
            try expect(followUp.usesWebSearch, "Follow-up lost required search policy")
            try expect(
                followUp.instructions?.contains("Never use tools") == false, "Search follow-up forbids search"
            )
            try expectEqual(fixture.requests.count, 1, "Unexpected automatic requests")
        },
        CheckCase("search: missing or failed search cannot produce successful completion") { _ in
            for output in [
                [], [["type": "web_search_call", "status": "failed", "action": ["type": "search"]]],
            ] as [[[String: Any]]] {
                var response = ResponseAccumulator()
                try response.consume(
                    try JSONSerialization.data(withJSONObject: [
                        "type": "response.completed",
                        "response": [
                            "status": "completed",
                            "output": output + [
                                ["content": [["type": "output_text", "text": "Unverified"]]]
                            ],
                        ],
                    ]))
                try expectThrows(EZError.self, matching: { $0.message.contains("required web search") }) {
                    try response.requireCompleted(webSearchRequired: true)
                }
            }

        },
        CheckCase("search: unsafe citation URLs and invalid offsets cannot create executable links") { _ in
            try expect(
                WebCitation(annotation: [
                    "type": "url_citation", "url": "javascript:alert(1)", "start_index": 0, "end_index": 2,
                ]) == nil, "Unsafe URL accepted")
            let citation = WebCitation(annotation: [
                "type": "url_citation", "url": "https://example.com/", "title": "Source", "start_index": 500,
                "end_index": 501,
            ])!
            try expect(
                WebCitation.markdown("Short", citations: [citation]).contains(
                    "[Source](https://example.com/)"), "Invalid offset hid source")
        },
        CheckCase("image output: history saves exact returned GIF bytes") { directory in
            let gif = try Data(
                contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                    .appendingPathComponent("../../../../contracts/fixtures/animation.gif"))
            let store = try HistoryStore(directory: directory)
            var entry = HistoryEntry(
                mode: .ask, query: "Tree", model: "gpt-image-2.6-flare", effort: "", requestedServiceTier: nil
            )
            entry.imageData = gif
            try store.append(entry)
            try expectEqual(try store.image(for: store.load()[0]), gif, "Saved GIF changed")
        },
        CheckCase("image input: history saves source separately, restores it and deletes both images") {
            directory in
            let store = try HistoryStore(directory: directory)
            var entry = HistoryEntry(
                mode: .ask, query: "meme", model: "test", effort: "", requestedServiceTier: nil)
            entry.status = "completed"
            entry.inputImage = try ImageAttachment(data: fixturePNG, name: "my sketch.png")
            entry.imageData = fixturePNG
            try store.append(entry)
            let json = try historySQL(store.url, "SELECT data FROM ez_entry") ?? ""
            try expect(
                !json.contains(fixturePNG.base64EncodedString()), "Image bytes entered the JSON payload")
            let saved = try store.load()[0]
            try expect(saved.inputImage?.data == nil, "Metadata decoded bytes")
            try expectEqual(try store.inputImage(for: saved)?.data, fixturePNG, "Input image not restored")
            try store.delete(entry.recordID)
            try expect(try store.load().isEmpty, "Deleted images left a visible history record")
            let masked = try store.get(entry.recordID, visibility: .masked)
            _ = try store.purge(
                entry.recordID, write: HistoryWrite(expectedRevision: masked?.revision))
            try expectEqual(
                try historySQL(store.url, "SELECT count(*) FROM ez_entry"), "0",
                "Image row survived permanent deletion")
            try expect(
                !FileManager.default.fileExists(atPath: directory.appendingPathComponent("images").path),
                "SQLite history created a deprecated image directory")
        },
        CheckCase("image input: invalid and oversized inputs fail locally and missing blobs are rejected") {
            directory in
            try expectThrows(NativeValueError.self) {
                _ = try ImageAttachment(data: Data("not an image".utf8), name: "fake.png")
            }
            try expectThrows(NativeValueError.self) {
                _ = try ImageAttachment(
                    data: Data(repeating: 0, count: ImageAttachment.byteLimit + 1), name: "huge.png")
            }
            let store = try HistoryStore(directory: directory)
            var entry = HistoryEntry(
                mode: .ask, query: "meme", model: "test", effort: "", requestedServiceTier: nil)
            entry.inputImage = try ImageAttachment(data: fixturePNG, name: "sketch.png")
            try store.append(entry)
            let saved = try store.load()[0]
            _ = try historySQL(store.url, "UPDATE ez_entry SET input_image=NULL")
            try expectThrows(EZError.self) { _ = try store.inputImage(for: saved) }
        },
        CheckCase("actions: seed current starters and decode old actions") { directory in
            var config = Configuration.starters()
            try expectEqual(
                config.presets.map(\.name), ["Current", "Illustration", "Research", "Make meme"],
                "Starter presets")
            try expectEqual(
                config.actions.map(\.name),
                QueryMode.allCases.map(\.rawValue) + ["Lookup", "Illustration", "Research", "Make meme"],
                "Starter actions")
            try expect(
                config.presets.allSatisfy { $0.model.isEmpty }, "Starters should await model discovery")
            try expectEqual(config.unassignedStarterID, config.presets.first?.id, "Missing Current marker")
            let store = ConfigurationStore(
                directory: directory,
                shared: SharedPresetsStore(url: directory.appendingPathComponent("settings.json")))
            config = try store.save(config)
            config.actions.removeAll { $0.webSearch }
            try store.save(config)
            try expectEqual(try store.load()?.actions, config.actions, "Removed starter returned")
            let old =
                "{\"id\":\"\(UUID())\",\"name\":\"Old\",\"presetID\":\"\(UUID())\",\"template\":\"{{text}}\"}"
            let action = try JSONDecoder().decode(Action.self, from: Data(old.utf8))
            try expect(!action.webSearch && action.imageInput == nil, "Old action behavior changed")
        },
    ]
}

private let searchEvents = """
    data: {"type":"response.web_search_call.searching"}

    data: {"type":"response.completed","response":{"status":"completed","output":[{"type":"web_search_call","status":"completed","action":{"type":"search"}},{"type":"message","content":[{"type":"output_text","text":"😀 News","annotations":[{"type":"url_citation","start_index":2,"end_index":6,"url":"https://example.com/news","title":"News source"}]}]}]}}


    """
