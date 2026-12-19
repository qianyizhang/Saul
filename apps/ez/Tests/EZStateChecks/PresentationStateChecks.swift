import EZCore
import Foundation
import SaulTestSupport

@testable import EZApplication

private struct PresentationFixture: Decodable {
    struct Status: Decodable {
        let state: String
        let label: String
        let tone: String
        let app: String?
    }

    struct Option: Decodable {
        let kind: String
        let value: String
        let label: String
    }

    struct Seconds: Decodable {
        let value: Double?
        let label: String
    }

    struct Tier: Decodable {
        let value: String?
        let requested: String
        let served: String
    }

    let executionStatus: [Status]
    let saveState: [Status]
    let options: [Option]
    let seconds: [Seconds]
    let tiers: [Tier]
}

@MainActor func presentationStateChecks() -> [CheckCase] {
    [
        CheckCase("reader: spelling columns and native Find respect their boundaries") { _ in
            let pair = SpellingColumns.minimumWidth * 2 + SpellingColumns.gap
            try expect(!SpellingColumns.fit(in: pair.nextDown), "Crowded spelling columns")
            try expect(SpellingColumns.fit(in: pair), "Two full columns did not fit")
            let text = String(repeating: "é", count: InputOutputInspector.inlineByteLimit / "é".utf8.count)
            try expect(!InputOutputInspector.needsFindBar(text), "Inline text got a Find bar")
            try expect(InputOutputInspector.needsFindBar(text + "a"), "Long Unicode text lost Find")
        },
        CheckCase("pronunciation: unavailable voice leaves a recoverable local notice") { _ in
            let player = PronunciationPlayer()
            player.play("serendipity", language: "en-GB", voiceForLanguage: { _ in nil })
            try expect(player.unavailable, "Missing voice went unreported")
            player.stop()
            try expect(!player.unavailable, "Stopped reader retained its playback failure")
        },
        CheckCase("pronunciation: associate IPA with its English term and preserve surrounding Markdown") {
            _ in
            let raw = "发现 📚 **serendipity** /ˌsɛrənˈdɪpəti/表示意外发现，then **look up** /lʊk ʌp/."
            let answer = AnswerDocument(raw, pronunciation: .english)
            let matches = answer.speakers
            try expect(AnswerDocument(raw).speakers.isEmpty, "Unexpected speech in plain reading mode")
            try expectEqual(matches.map(\.word), ["serendipity", "look up"], "Speaker targets drifted")
            let plain = String(answer.content.characters) as NSString
            try expectEqual(
                matches.map { plain.substring(with: $0.sourceRange) }, [" /ˌsɛrənˈdɪpəti/", " /lʊk ʌp/"],
                "Replacement ranges included the wrong text")
            for text in [
                "**root** /usr/bin", "**word** /abc/", "**word** /ˈ/", "**word** /wɝd", "**word** /wɝd/path",
                "https://example.org/θ/", "`**test** /tɛst/`", "**test** `/tɛst/`",
                "[**test**](https://example.org) /tɛst/", "**test** [/tɛst/](https://example.org)",
                "**two** unrelated /tuː/", "**中文** /tɛst/",
            ] {
                try expect(
                    AnswerDocument(text, pronunciation: .english).speakers.isEmpty,
                    "False pronunciation in \(text)")
            }
        },
        CheckCase("answer document: partial selections preserve Unicode, punctuation and exact IPA spacing") {
            _ in
            let document = AnswerDocument("📚 **word**   /wɝd/ and **test** /tɛst/!", pronunciation: .english)
            let displayed = "📚 word\u{fffc} and test\u{fffc}!" as NSString
            let original = String(document.content.characters) as NSString
            for (visible, expected) in [
                ("📚 word", "📚 word"), ("\u{fffc} and test", "   /wɝd/ and test"),
                ("test\u{fffc}!", "test /tɛst/!"), ("\u{fffc} and test\u{fffc}", "   /wɝd/ and test /tɛst/"),
                ("!", "!"),
            ] {
                let range = document.sourceRange(for: displayed.range(of: visible))
                try expectEqual(original.substring(with: range), expected, "Selection moved across IPA")
            }
        },
        CheckCase("state: presentation matches shared statuses, options, times and tiers") { _ in
            let fixture = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                .appendingPathComponent("../../../../contracts/fixtures/presentation.json")
                .standardizedFileURL
            let data = try Data(contentsOf: fixture)
            let examples = try JSONDecoder().decode(PresentationFixture.self, from: data)
            for row in examples.executionStatus where row.app == nil || row.app == "ez" {
                let presentation = Presentation.status(row.state)
                try expectEqual(presentation?.label, row.label, "Status label for \(row.state)")
                try expectEqual(
                    presentation.map { String(describing: $0.tone) }, row.tone,
                    "Status tone for \(row.state)")
            }
            for row in examples.saveState {
                let presentation = Presentation.saveState(row.state)
                try expectEqual(presentation?.label, row.label, "Save label for \(row.state)")
                try expectEqual(presentation?.tone.rawValue, row.tone, "Save tone for \(row.state)")
            }
            let options: [String: PresentationOption] = [
                "capability": .capability, "effort": .effort, "outputFormat": .outputFormat,
                "imageSize": .imageSize,
                "imageQuality": .imageQuality, "voice": .voice,
            ]
            for row in examples.options {
                guard let kind = options[row.kind] else { throw CheckFailure("Unknown option \(row.kind)") }
                try expectEqual(
                    Presentation.formatOption(row.value, as: kind), row.label, "Option \(row.kind)")
            }
            for row in examples.seconds {
                try expectEqual(Presentation.seconds(row.value), row.label, "Observed duration")
            }
            for row in examples.tiers {
                try expectEqual(Presentation.requestedSpeed(row.value), row.requested, "Requested speed")
                try expectEqual(Presentation.servedTier(row.value), row.served, "Served tier")
            }
        },
        stateCase("Dictionary uses its Run label without changing template keys") { fixture in
            let lookup = fixture.model.lookup
            lookup.chooseAction(fixture.single.id)
            try expectEqual(lookup.inputFields, ["text"], "Dictionary template key changed")
            try expectEqual(
                lookup.currentAction?.inputLabel("text"), "Word or phrase", "Missing Dictionary label")
            try expectEqual(
                lookup.requestIssue, "Enter a value for ‘Word or phrase’ before running.",
                "Run validation disagrees with the field label")
            lookup.setInput("petrichor", for: "text")
            try expectEqual(lookup.requestIssue, nil, "Legacy input key no longer satisfies validation")
            let entry = try fixture.single.prepare(
                values: lookup.inputValues, preset: fixture.configuration.presets[0],
                models: fixture.model.modelsForPreset(fixture.configuration.presets[0]),
                provider: .chatGPTPlan)
            try expectEqual(entry.inputValues, ["text": "petrichor"], "Saved template key changed")
            var edited = fixture.single
            edited.template = "{{My own term}}"
            try expectEqual(edited.inputLabel("My own term"), "My own term", "User field label changed")
            lookup.chooseAction(fixture.multi.id)
            try expectEqual(
                lookup.requestIssue, "Enter a value for ‘fuzzy term’ before running.",
                "Custom input validation lost its name")
        },
        stateCase("Quick Lookup only labels an earlier saved answer when the draft differs") { fixture in
            let lookup = fixture.model.lookup
            lookup.chooseAction(fixture.single.id)
            lookup.query = "Serendipity"
            let preset = fixture.configuration.presets[0]
            var entry = try fixture.single.prepare(
                values: lookup.inputValues, preset: preset, models: fixture.model.modelsForPreset(preset),
                provider: .chatGPTPlan)
            entry.status = "completed"
            try expect(!lookup.hasSeparateDraft(for: entry), "The current answer was labeled as earlier")
            lookup.chooseLookupPreset(fixture.alternate.id)
            try expect(lookup.hasSeparateDraft(for: entry), "The changed Run preset was ignored")
            lookup.chooseLookupPreset(nil)
            lookup.query = "A different question"
            lookup.followUpDrafts[entry.id] = "A separate follow-up"
            try expect(lookup.hasSeparateDraft(for: entry), "Distinct draft and earlier answer were combined")
            for status in ["pending", "unsaved"] {
                entry.status = status
                try expect(
                    !lookup.hasSeparateDraft(for: entry), "Current \(status) result was labeled as earlier")
            }
            try expectEqual(lookup.query, "A different question", "The new draft changed")
            try expectEqual(
                lookup.followUpDrafts[entry.id], "A separate follow-up", "The follow-up draft changed")
        },
        CheckCase("state: Details retains partial telemetry and observed zeros") { _ in
            var entry = HistoryEntry(
                mode: .ask, query: "Metrics", model: "fixture", effort: "", requestedServiceTier: nil)
            entry.metrics = ResponseMetrics()
            try expect(RecordedLookupMetrics(entry: entry).isEmpty, "Empty telemetry became measurements")
            entry.metrics = ResponseMetrics(inputTokens: 0, outputTokens: 0, timeToFirstTokenSeconds: 0)
            let partial = RecordedLookupMetrics(entry: entry)
            try expectEqual(
                partial.tokens.map(\.label), ["Input", "Output"], "Partial counts lost their meaning")
            try expectEqual(partial.tokens.map(\.value), ["0", "0"], "Zero tokens were treated as missing")
            try expectEqual(partial.timing.map(\.value), ["0.0 s"], "Zero time was treated as missing")
            try expectEqual(partial.throughput, nil, "Missing reasoning usage fabricated answer speed")
            entry.metrics = ResponseMetrics(
                inputTokens: 12, reasoningTokens: 3, outputTokens: 7, timeToFirstTokenSeconds: 0,
                durationSeconds: 2)
            let complete = RecordedLookupMetrics(entry: entry)
            try expectEqual(
                complete.tokens.map(\.label), ["Input", "Thinking", "Answer"], "Count categories drifted")
            try expectEqual(
                complete.timing.map(\.label), ["First text", "Total time"], "Timing label drifted")
            try expectEqual(complete.throughput?.value, "2.0 tokens/s", "Throughput lost its units")
        },
    ]
}
