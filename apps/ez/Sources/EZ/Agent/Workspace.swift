import EZAgent
import EZCore
import Foundation
import SaulNativeValues

extension UUID { var wireID: String { uuidString.lowercased() } }
extension Action {
    var supportsAgentText: Bool {
        capability == .write && !webSearch && imageInput == nil && sharedTarget != .agent
    }
}
extension Dictionary where Key == String, Value == Any {
    func string(_ key: String) throws -> String {
        guard let value = self[key] as? String, !value.isEmpty else { throw AgentError.invalid }
        return value
    }
    func uuid(_ key: String) throws -> UUID {
        guard let id = UUID(uuidString: try string(key)) else { throw AgentError.invalid }
        return id
    }
}

extension AgentAccess {
    private func supportsDraft(_ lookup: LookupSession) -> Bool {
        lookup.currentAction?.supportsAgentText == true && !lookup.hasImageInput && lookup.replayEntry == nil
    }
    private func missingInputs(_ lookup: LookupSession) -> [String] {
        lookup.inputFields.filter {
            (lookup.inputValues[$0] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    // Preflight may expose these codes, never the underlying inputs, provider errors or prompt.
    func draftBlocker(_ model: AppModel) -> (code: String, reason: String)? {
        let lookup = model.lookup
        if model.showSettings { return ("settings_open", "Finish editing and close Settings.") }
        if lookup.busy { return ("busy", "Wait for the current lookup to finish.") }
        if !supportsDraft(lookup) {
            return ("unsupported_draft", "Choose a text Action without search, images or saved replay.")
        }
        if lookup.canSend { return nil }
        if !missingInputs(lookup).isEmpty { return ("missing_inputs", "Fill the missing inputs.") }
        if lookup.currentPreset == nil {
            return ("preset_unavailable", "Check the Action’s default preset in Settings → Actions.")
        }
        if lookup.connectionIssue != nil { return ("connection", "Check Settings → Connections.") }
        if lookup.requestIssue != nil {
            return ("invalid_request", "Review the inputs and Model Preset in EZ.")
        }
        return ("unavailable", "Wait for EZ to finish saving or check Library availability.")
    }

    private func draft(_ model: AppModel, _ pair: AgentPair) throws -> Object {
        let lookup = model.lookup
        let values = lookup.inputValues
        let missing = missingInputs(lookup)
        let blocker = draftBlocker(model)
        let stamp = try revision([
            pair.revision.wireID, lookup.inputRevision.wireID,
            try object(JSONEncoder().encode(model.configuration)),
        ])
        var view: Object = [
            "revision": stamp, "values": values, "fields": lookup.inputFields, "missing": missing,
            "inputBytes": values.values.reduce(0) { $0 + $1.utf8.count }, "occupied": lookup.hasRetainedDraft,
            "ready": blocker == nil, "lookupView": lookup.lookupView.rawValue,
            "settingsOpen": model.showSettings, "submitted": lookup.draftSubmitted, "busy": lookup.busy,
        ]
        view["actionId"] = lookup.currentAction?.id.wireID
        view["actionName"] = lookup.currentAction?.name
        view["presetId"] = lookup.currentPreset?.id.wireID
        view["modelPreset"] = lookup.currentPreset?.name
        view["model"] = lookup.currentPreset?.model
        view["presetSource"] = lookup.presetSource.rawValue
        view["blocker"] = blocker?.code
        view["reason"] = blocker?.reason
        return view
    }
    func workspace(_ op: AgentOperation, _ args: Object, _ pair: AgentPair, _ model: AppModel) async throws
        -> Object
    {
        let lookup = model.lookup
        if op == .actionsStatus || op == .actionsStop || op == .actionsTraces {
            guard let run = runs[pair.revision] else { throw AgentError.missing }
            if op != .actionsStatus || args["runId"] != nil {
                guard try args.string("runId") == run.review else { throw AgentError.missing }
            }
            if op == .actionsTraces { return try await trace(.native(run.id), model) }
            let runId = run.review
            var value: Object = ["runId": runId, "id": "ez:" + run.id.wireID, "submitted": true]
            if let current = lookup.runningAttempt, current.entry.id == run.id {
                if op == .actionsStop && lookup.canStop {
                    lookup.stop()
                    await lookup.waitForPersistence()
                    try check(pair)
                    return try await workspace(.actionsStatus, args, pair, model)
                }
                value["status"] = String(describing: current.phase)
            } else if let saved = try await model.library?.reader.get(.native(run.id)) {
                value["status"] = saved.value.status
                if saved.value.status == "completed" {
                    value["output"] = String(saved.value.response.prefix(32000))
                    value["truncated"] = saved.value.response.count > 32000
                }
            } else {
                throw AgentError.unknown
            }
            return value
        }
        if op == .actionsRun, let run = runs[pair.revision], run.review == args["review"] as? String {
            return try await workspace(.actionsStatus, ["runId": run.review], pair, model)
        }
        if !lookup.busy && !model.showSettings { _ = try model.readCurrentConfiguration() }
        var view = try draft(model, pair)
        if op == .draftRead { return view }
        guard !lookup.busy, !model.showSettings else { throw AgentError.busy }
        if op == .draftPrepare {
            guard view["revision"] as? String == args["revision"] as? String else { throw AgentError.changed }
            let actionID = try args.uuid("actionId")
            guard let action = model.configuration.actions.first(where: { $0.id == actionID }) else {
                throw AgentError.missing
            }
            guard let values = args["values"] as? [String: String] else { throw AgentError.invalid }
            try lookup.prepareAgentDraft(
                action: action, presetID: args["presetId"] == nil ? nil : try args.uuid("presetId"),
                values: values, replace: args["replace"] as? Bool == true)
            return try draft(model, pair)
        }
        let review = try revision(["submit", view["revision"] as? String ?? ""])
        if op == .actionsPreview {
            view["review"] = review
            view["destination"] = "Library"
            return view
        }
        guard op == .actionsRun, review == args["review"] as? String else { throw AgentError.changed }
        guard view["ready"] as? Bool == true else {
            throw AgentError(
                "invalid_input", "Draft is not ready.",
                "Check draft read and resolve missing fields or connection issues.")
        }
        lookup.send()
        guard let id = lookup.runningAttempt?.entry.id else { throw AgentError.changed }
        runs[pair.revision] = (review, id)
        return ["runId": review, "status": "started", "id": "ez:" + id.wireID, "submitted": true]
    }
}
