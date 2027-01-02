import Combine
import EZAgent
import EZCore
import Foundation
import SaulTestSupport

@testable import EZApplication
@testable import EZFixtureSupport

@MainActor private struct Client {
    let home: URL
    func run(_ arguments: [String], stdin: Data = Data(), success: Bool = true) async throws -> Data {
        let cli = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
            .appendingPathComponent("ez-cli")
        let directory = home.path
        return try await Task.detached {
            let process = Process()
            process.executableURL = cli
            process.environment = [
                "EZ_AGENT_HOME": directory, "EZ_INTEGRATION": "fixture", "PATH": "/usr/bin:/bin",
            ]
            process.arguments = arguments
            let input = Pipe()
            let output = Pipe()
            process.standardInput = input
            process.standardOutput = output
            process.standardError = output
            try process.run()
            input.fileHandleForWriting.write(stdin)
            input.fileHandleForWriting.closeFile()
            let data = output.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            if (process.terminationStatus == 0) != success {
                throw CheckFailure(
                    "Unexpected \(arguments) outcome: \(String(decoding:data.prefix(350),as:UTF8.self))")
            }
            return data
        }.value
    }
    func request(_ op: String, _ args: Object = [:], error: String? = nil) async throws -> Object {
        let data = try await run(
            op.components(separatedBy: " ") + ["-"], stdin: encoded(args), success: error == nil)
        let result = try object(data)
        if let error { try expectEqual(result["code"] as? String, error, op) }
        return result
    }
}
@MainActor func agentChecks() -> [CheckCase] {
    [
        CheckCase("agent: CLI help, tools and MCP discovery agree for every operation") { directory in
            let cli = Client(home: directory)
            let operations = AgentOperation.allCases
            try expectEqual(Set(operations.map(\.tool)).count, operations.count, "Duplicate tool name")
            let tools = try await cli.run(["tools"])
            let advertised = try JSONSerialization.jsonObject(with: tools)
            try expectEqual(try encoded(advertised), try encoded(operations.map(\.commandSchema)), "CLI list")
            let request = try encoded(["jsonrpc": "2.0", "id": 1, "method": "tools/list"] as Object)
            let reply = try object(await cli.run(["mcp"], stdin: request + Data([10])))
            guard let result = reply["result"] as? Object, let schemas = result["tools"] as? [Object] else {
                throw CheckFailure("No MCP tools")
            }
            try expectEqual(try encoded(schemas), try encoded(operations.map(\.schema)), "MCP list")
            for (op, schema) in zip(operations, schemas) {
                let data = try await cli.run(["help"] + op.rawValue.components(separatedBy: " "))
                var topic = try object(data)
                try expectEqual(topic.removeValue(forKey: "command") as? String, op.rawValue, "CLI name")
                try expectEqual(try encoded(topic), try encoded(schema), op.rawValue)
                try expectEqual(
                    try schema.string("name"), "ez_" + op.rawValue.replacingOccurrences(of: " ", with: "_"),
                    "MCP name")
            }
        },
        CheckCase("agent: shared command examples agree with Saul") { _ in
            let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent(
                "../../../../contracts/fixtures/agent-operations.json")
            guard let examples = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [Object]
            else { throw CheckFailure("No examples") }
            for example in examples {
                guard let op = AgentOperation(rawValue: try example.string("command")),
                    let input = example["input"] as? Object
                else { throw CheckFailure("Missing command") }
                try expectEqual(
                    (try? op.validate(input)) == nil, example["reject"] as? Bool ?? false, op.rawValue)
            }
        },
        CheckCase("agent: presets, private preflight and reviewed creation in both scopes") { directory in
            let home = URL(fileURLWithPath: "/tmp/ez-create-" + UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: home) }
            let cli = Client(home: home)
            let code = String(decoding: try await cli.run(["pair", "fixture"]), as: UTF8.self)
            let shared = SharedPresetsStore(url: directory.appendingPathComponent("settings.json"))
            let model = fixtureModel(directory: directory, sharedSettings: shared)
            let access = AgentAccess(model: model, home: home) { _ in }
            model.agents = access
            defer { model.shutdown() }
            access.pair(code)
            model.lookup.query = "Private input"
            let empty = try await cli.request("preflight")
            try expect(
                empty["draft"] == nil && empty["actions"] == nil && empty["lookupView"] == nil
                    && empty["blocker"] == nil, "Preflight leaked ungranted data")
            let initial = access.entries[0]
            access.apply(.read, to: initial)
            access.apply(.run, to: initial)
            try expectEqual(access.entries[0].grants, [.draft], "Stale preset changed grants")
            let read = try await cli.request("preflight")
            try expect(
                read["actions"] == nil && (read["draft"] as? [String: Bool])?["occupied"] == true,
                "Draft metadata")
            try expect(
                !String(decoding: try encoded(read), as: UTF8.self).contains("Private input"), "Draft leaked")
            access.apply(.run, to: access.entries[0])
            try expectEqual(
                access.entries[0].grants, AgentAccess.draftGrants.union([.runActions]),
                "Excess Run permissions")
            access.apply(.prepare, to: access.entries[0])
            try expectEqual(access.entries[0].grants, AgentAccess.draftGrants, "Prepare retained Run")
            guard let preset = model.configuration.presets.first(where: { $0.capability == .write }) else {
                throw CheckFailure("Missing preset")
            }
            let original = model.lookup.selectedActionID
            for scope in ["local", "shared"] {
                let edit = [
                    "kind": "createAction", "scope": scope, "name": "Summary " + scope,
                    "presetId": preset.id.wireID, "instructions": "Private instructions",
                ]
                let count = model.configuration.actions.count
                let plan = try await cli.request("settings preview", ["edit": edit])
                try expectEqual(plan["scope"] as? String, scope, "Wrong creation scope")
                try expectEqual(model.configuration.actions.count, count, "Preview wrote an Action")
                let denied: Object = ["edit": edit, "review": try plan.string("review")]
                _ = try await cli.request("settings apply", denied, error: "permission_denied")
                let editGrant: Grant = scope == "shared" ? .editSharedActions : .editSettings
                access.toggle(access.entries[0], editGrant)
                _ = try await cli.request("settings apply", denied, error: "permission_denied")
                access.toggle(access.entries[0], editGrant)
                access.toggle(
                    access.entries[0], scope == "shared" ? .createSharedActions : .createLocalActions)
                _ = try await cli.request("settings apply", denied, error: "conflict")
                let valid = try await cli.request("settings preview", ["edit": edit])
                var altered = edit
                altered["name"] = "Unreviewed"
                _ = try await cli.request(
                    "settings apply", ["edit": altered, "review": try valid.string("review")],
                    error: "conflict")
                let saved = try await cli.request(
                    "settings apply", ["edit": edit, "review": try valid.string("review")])
                let id = try saved.string("actionId")
                let detail = try await cli.request("settings read", ["actionId": id])
                let action = detail["action"] as? Object
                try expectEqual(action?["template"] as? String, "{{text}}", "Unexpected default template")
                try expectEqual(action?["scope"] as? String, scope, "Saved wrong scope")
                let rename: Object = ["kind": "action", "actionId": id, "patch": ["name": "Changed"]]
                let renamePlan = try await cli.request("settings preview", ["edit": rename])
                _ = try await cli.request(
                    "settings apply", ["edit": rename, "review": try renamePlan.string("review")],
                    error: "permission_denied")
                let report = try await cli.request("preflight")
                try expect(
                    (report["actions"] as? [Object])?.contains(where: { $0["id"] as? String == id }) == true,
                    "New Action missing")
                try expect(
                    !String(decoding: try encoded(report), as: UTF8.self).contains("Private"),
                    "Preflight leaked content")
                _ = try await cli.request("settings preview", ["edit": edit], error: "invalid_input")
                try expectEqual(model.lookup.selectedActionID, original, "Creation selected Action")
                try expectEqual(model.lookup.query, "Private input", "Creation replaced draft")
            }
            let invalid = [
                "kind": "createAction", "scope": "shared", "name": "Bad", "presetId": preset.id.wireID,
                "template": "{{other}}", "instructions": "",
            ]
            _ = try await cli.request("settings preview", ["edit": invalid], error: "invalid_input")
            access.toggle(access.entries[0])
            access.apply(.run, to: access.entries[0])
            try expect(!access.entries[0].grants.contains(.runActions), "Paused preset enabled Run")
        },
        CheckCase("agent: signed native CLI, protected draft, edits, run and Library without Chrome") {
            directory in
            let home = URL(fileURLWithPath: "/tmp/ez-" + UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: home) }
            let cli = Client(home: home)
            _ = try await cli.run(["tools"])
            let usage = String(decoding: try await cli.run(["help"]), as: UTF8.self)
            try expect(
                usage.prefix(while: { !$0.isNewline }).contains("preflight"), "Missing preflight in help")
            _ = try await cli.request("status", error: "app_not_running")
            let code = String(decoding: try await cli.run(["pair", "fixture"]), as: UTF8.self)
            let store = try HistoryStore(directory: directory)
            var config = Configuration.starters(model: "fixture", effort: "low", fast: false)
            config.bindFixtureAccount()
            for index in config.presets.indices where config.presets[index].model.isEmpty {
                config.presets[index].model =
                    config.presets[index].capability == .draw ? "gpt-image-2.6-flare" : "fixture"
            }
            try ConfigurationStore(directory: directory).save(config)
            var count = 0
            let execution = AttemptExecution(
                generate: { _, _ in
                    count += 1
                    if count > 1 { try await Task.sleep(for: .seconds(20)) }
                    var result = ResponseAccumulator()
                    try result.consume(
                        Data(#"{"type":"response.output_text.delta","delta":"Synthetic result"}"#.utf8),
                        elapsedSeconds: 0.2)
                    try result.consume(
                        Data(#"{"type":"response.completed","response":{"status":"completed"}}"#.utf8),
                        elapsedSeconds: 0.3)
                    return .text(result)
                }, append: { try store.append($0) }, delete: { try store.discardPending($0) })
            let model = fixtureModel(directory: directory, attemptExecution: execution, includesLibrary: true)
            var shown: [String] = []
            let access = AgentAccess(model: model, home: home) { shown.append($0) }
            model.agents = access
            defer { model.shutdown() }
            access.pair(code)
            @MainActor func toggle(_ grant: Grant) throws {
                guard let pair = access.entries.first else {
                    throw CheckFailure(access.error ?? "Pairing unavailable")
                }
                access.toggle(pair, grant)
            }
            try expect(access.listening, access.error ?? "No listener")
            _ = try await cli.request("status")
            let incompatible = try AgentSocket(home: home)
            try await incompatible.sendAsync(encoded(["protocol": 0]))
            let error = try object(await incompatible.readAsync())
            try expectEqual(error["code"] as? String, "version_mismatch", "Wrong protocol")
            let invalid = try AgentSocket(home: home)
            try await invalid.sendAsync(
                encoded(["protocol": AgentWire.version, "name": "fixture"] as Object))
            _ = try await invalid.readAsync()
            try await invalid.sendAsync(Data(repeating: 1, count: 68))
            let denied = try object(await invalid.readAsync())
            try expectEqual(denied["code"] as? String, "permission_denied", "Invalid proof")
            _ = try await cli.request("draft read", error: "permission_denied")
            try toggle(.settings)
            let inventory = try await cli.request("settings read")
            guard let actions = inventory["actions"] as? [Object],
                let first = actions.first(where: { $0["fields"] as? [String] == ["text"] })
            else { throw CheckFailure("Missing text Action") }
            let id = try first.string("id")
            guard let target = first["target"] as? Object else { throw CheckFailure("Missing target") }
            let edit: Object = [
                "kind": "action", "actionId": id,
                "patch": ["name": "Reviewed edit", "presetId": try target.string("presetId").uppercased()],
            ]
            let preview = try await cli.request("settings preview", ["edit": edit])
            try expectEqual(
                (preview["changes"] as? [Object])?.compactMap { $0["field"] as? String }, ["name"],
                "Changing UUID case should not change the preset")
            _ = try await cli.request(
                "settings apply", ["edit": edit, "review": try preview.string("review")],
                error: "permission_denied")
            try toggle(.editSettings)
            _ = try await cli.request(
                "settings apply", ["edit": edit, "review": try preview.string("review")], error: "conflict")
            let plan = try await cli.request("settings preview", ["edit": edit])
            _ = try await cli.request("settings apply", ["edit": edit, "review": try plan.string("review")])
            try toggle(.draft)
            try toggle(.prepareDraft)
            try toggle(.showWindow)
            try toggle(.runActions)
            try toggle(.library)
            try toggle(.organizeLibrary)
            _ = try await cli.request("actions status", error: "not_found")
            let draft = try await cli.request("draft read")
            guard let search = actions.first(where: { $0["webSearch"] as? Bool == true }) else {
                throw CheckFailure("Missing search Action")
            }
            _ = try await cli.request(
                "draft prepare",
                [
                    "actionId": try search.string("id"), "revision": try draft.string("revision"),
                    "values": ["Question": "Search fixture"],
                ], error: "invalid_input")
            let unchanged = try await cli.request("draft read")
            try expectEqual(
                try unchanged.string("revision"), try draft.string("revision"), "Search altered draft")
            let text = String(repeating: "literal {{text}} 读\n", count: 1200)
            var prepare: Object = [
                "actionId": id, "values": ["text": text], "revision": try draft.string("revision"),
            ]
            let ready = try await cli.request("draft prepare", prepare)
            try expectEqual(try ready.string("lookupView"), "compose", "Prepared view")
            try expectEqual(try ready.string("presetSource"), "default", "Default preset source")
            try expect(ready["blocker"] == nil, "Ready draft reported blocked")
            model.showSettings = true
            let blocked = try await cli.request("draft read")
            let check = try await cli.request("preflight")
            try expectEqual(try blocked.string("blocker"), "settings_open", "Missing recovery")
            try expectEqual(try check.string("blocker"), try blocked.string("blocker"), "Readiness mismatch")
            model.showSettings = false
            try expectEqual(ready["inputBytes"] as? Int, text.utf8.count, "Input length")
            try expectEqual(ready["submitted"] as? Bool, false, "Prepared only")
            _ = try await cli.request("draft prepare", prepare, error: "conflict")
            prepare["revision"] = ready["revision"]
            _ = try await cli.request("draft prepare", prepare, error: "busy")
            for window in ["quick", "main"] { _ = try await cli.request("window show", ["window": window]) }
            try expectEqual(shown, ["quick", "main"], "Window requests")
            try expectEqual(model.lookup.query, text, "Window handoff")
            try expectEqual(count, 0, "Unexpected automatic send")
            let action = try await cli.request("actions preview")
            let review = try action.string("review")
            try expect(
                action["ready"] as? Bool == true,
                model.lookup.requestIssue ?? model.lookup.connectionIssue ?? "Draft not ready")
            let run = try await cli.request("actions run", ["review": review])
            await model.lookup.waitForPersistence()
            let saved = try await cli.request("actions status", ["runId": review])
            try expectEqual(saved["output"] as? String, "Synthetic result", "Saved answer")
            let recovered = try await cli.request("actions status")
            try expectEqual(try recovered.string("runId"), review, "Lost the latest run")
            try expectEqual(try recovered.string("id"), try run.string("id"), "Wrong Library record")
            _ = try await cli.request("actions status", ["runId": "other"], error: "not_found")
            _ = try await cli.request("actions stop", error: "invalid_input")
            // The composer can write back its binding when focus returns from Settings.
            model.lookup.setInput(text, for: "text")
            let echoed = try await cli.request("draft read")
            try expectEqual(try echoed.string("lookupView"), "read", "Agent missed the selected answer")
            model.lookup.editDraft()
            let editing = try await cli.request("draft read")
            try expectEqual(try editing.string("lookupView"), "editDraft", "Agent missed the retained editor")
            try expectEqual(
                try editing.string("revision"), try echoed.string("revision"), "Edit changed the revision")
            model.lookup.backToAnswer()
            try expectEqual(echoed["submitted"] as? Bool, true, "Identical binding lost submission")
            try expectEqual(try echoed.string("revision"), try ready.string("revision"), "Input drift")
            try model.saveConfiguration(model.configuration)
            let reconciled = try await cli.request("actions preview")
            try expectEqual(reconciled["submitted"] as? Bool, true, "Reconciliation lost submission")
            try expectEqual(try reconciled.string("review"), review, "No-op allowed another billable run")
            _ = try await cli.request("actions run", ["review": review])
            try expectEqual(count, 1, "Duplicate request")
            let key = try run.string("id")
            _ = try await cli.request("library read", ["id": key])
            let trace = try await cli.request("library traces", ["id": key])
            let actionTrace = try await cli.request("actions traces", ["runId": review])
            for reply in [trace, actionTrace] {
                try expectEqual(
                    (reply["events"] as? [Object])?.last?["kind"] as? String, "attempt.completed",
                    "Trace missing saved transition")
                try expect(reply["output"] == nil && reply["answer"] == nil, "Trace contained text")
            }
            _ = try await cli.request("actions traces", ["runId": "other"], error: "not_found")
            for change in ["bookmark", "delete", "restore", "unbookmark"] {
                let changeRequest = ["id": key, "change": change]
                let preview = try await cli.request("library preview", ["edit": changeRequest])
                let saved = try await cli.request(
                    "library apply", ["edit": changeRequest, "review": try preview.string("review")])
                if change == "delete" {
                    _ = try await cli.request("library traces", ["id": key], error: "not_found")
                    _ = try await cli.request("actions traces", ["runId": review], error: "not_found")
                }
                if change == "bookmark" || change == "unbookmark" {
                    _ = try await cli.request(
                        "library preview", ["edit": changeRequest], error: "invalid_input")
                    _ = try await cli.request(
                        "library apply", ["edit": changeRequest, "review": try preview.string("review")],
                        error: "invalid_input")
                    let page = try await cli.request("library list", ["id": key])
                    let item = (page["items"] as? [Object])?.first
                    try expectEqual(
                        item?["revision"] as? Int, saved["revision"] as? Int, "No-op wrote a revision")
                }
            }
            // The history refresh starts after SQLite commits and before the reply is read back.
            let bookmark = ["id": key, "change": "bookmark"]
            let planBookmark = try await cli.request("library preview", ["edit": bookmark])
            let revokeWrite = model.objectWillChange.filter { model.history.loading }.first().sink {
                if let pair = access.entries.first { access.toggle(pair, .organizeLibrary) }
            }
            _ = try await cli.request(
                "library apply", ["edit": bookmark, "review": try planBookmark.string("review")],
                error: "outcome_unknown")
            revokeWrite.cancel()
            _ = try await cli.request("actions status", error: "not_found")
            let after = try await cli.request("library list", ["id": key])
            try expectEqual(
                (after["items"] as? [Object])?.first?["bookmarked"] as? Bool, true, "Lost committed bookmark")
            let json = try encoded(
                [
                    "jsonrpc": "2.0", "id": 1, "method": "tools/call",
                    "params": ["name": "ez_capabilities", "arguments": Object()] as Object,
                ] as Object)
            let reply = try await cli.run(["mcp"], stdin: json + Data([10]))
            try expect(String(decoding: reply, as: UTF8.self).contains("ez_draft_prepare"), "MCP discovery")
            let submitted = try await cli.request("draft read")
            try expectEqual(submitted["submitted"] as? Bool, true, "Draft was submitted")
            model.lookup.query = "Changed"
            model.lookup.query = text
            let retyped = try await cli.request("draft read")
            try expectEqual(retyped["submitted"] as? Bool, false, "Reverted edit revived a submission")
            try expect(try retyped.string("revision") != submitted.string("revision"), "Stale review revived")
            model.lookup.query = "é"
            let composed = try await cli.request("actions preview")
            model.lookup.query = "e\u{301}"
            _ = try await cli.request(
                "actions run", ["review": try composed.string("review")], error: "conflict")
            model.lookup.query = "Stop test"
            let next = try await cli.request("actions preview")
            let nextReview = try next.string("review")
            model.lookup.query = "Unsent change"
            _ = try await cli.request("actions run", ["review": nextReview], error: "conflict")
            let latest = try await cli.request("actions preview")
            let newReview = try latest.string("review")
            _ = try await cli.request("actions run", ["review": newReview])
            let stopped = try await cli.request("actions stop", ["runId": newReview])
            try expectEqual(stopped["status"] as? String, "cancelled", "Saved cancellation")
            try expect(model.lookup.draftSubmitted, "Stop lost the submitted draft")
            var changed = model.configuration
            guard let index = changed.actions.firstIndex(where: { $0.id == model.lookup.selectedActionID })
            else { throw CheckFailure("Missing current Action") }
            changed.actions[index].systemPrompt += " Updated"
            try model.saveConfiguration(changed)
            let edited = try await cli.request("draft read")
            try expectEqual(edited["submitted"] as? Bool, false, "Changed Action retained submission")
            let prior = try await cli.request("actions status")
            try expectEqual(try prior.string("runId"), newReview, "Changed Action hid the last run")
            try toggle(.draft)
            _ = try await cli.request("draft read", error: "permission_denied")
            _ = try await cli.request("actions status", error: "permission_denied")
            if let pair = access.entries.first { access.revoke(pair) }
            _ = try await cli.request("status", error: "app_not_running")
            let pending = try object(await cli.run(["pair", "fixture", "--request"]))
            try expect(!access.listening, "Request silently enabled access")
            guard let invite = access.invitation() else { throw CheckFailure("Missing public request") }
            try expectEqual(
                pending["confirmation"] as? String, AgentWire.confirmation(invite), "Mismatched confirmation")
            access.pair(invite, allowDrafts: true, requested: true)
            try expect(access.invitation() == nil, "Approved invitation retained")
            _ = try await cli.request("draft read")
            _ = try await cli.request("actions preview", error: "permission_denied")
            _ = try await cli.request("library list", error: "permission_denied")
            guard let granted = access.entries.first else { throw CheckFailure("No registration") }
            try expectEqual(
                granted.grants, Set([Grant.draft, .prepareDraft, .settings, .showWindow]), "Excess authority")
            model.shutdown()
            _ = try await cli.request("status", error: "app_not_running")
        },
    ]
}
