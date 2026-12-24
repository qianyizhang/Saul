import EZAgent
import EZCore
import Foundation
import SaulNativeValues

extension AgentAccess {
    private func describe(_ action: Action, _ config: Configuration, detail: Bool) -> Object {
        let available = config.presets.contains {
            $0.id == action.presetID && action.capability == $0.capability
        }
        var value: Object = [
            "id": action.id.wireID, "name": action.name,
            "scope": action.sharedTarget == nil ? "local" : "shared",
            "target": ["kind": action.sharedTarget?.rawValue ?? "model", "presetId": action.presetID.wireID],
            "presetAvailable": available && action.sharedTarget != .agent,
            "capability": action.capability.rawValue,
            "fields": (try? action.validatedTemplate().fields) ?? [], "webSearch": action.webSearch,
        ]
        if detail {
            value["instructions"] = action.systemPrompt
            value["template"] = action.template
            value["includeContext"] = action.includeContext
        }
        return value
    }
    func settings(_ op: AgentOperation, _ args: Object, _ pair: AgentPair, _ model: AppModel) throws -> Object
    {
        let config = try model.readCurrentConfiguration()
        if op == .settingsRead {
            if args["actionId"] != nil {
                let id = try args.uuid("actionId")
                guard let action = config.actions.first(where: { $0.id == id }) else {
                    throw AgentError.missing
                }
                return ["action": describe(action, config, detail: true)]
            }
            var result: Object = [
                "actions": config.actions.map { describe($0, config, detail: false) },
                "preferences": ["minimumMode": model.minimumMode],
            ]
            result["modelPresets"] = config.presets.map { preset -> Object in
                [
                    "id": preset.id.wireID, "name": preset.name, "model": preset.model,
                    "effort": preset.effort, "fast": preset.fast, "capability": preset.capability.rawValue,
                    "scope": config.sharedPresetRevision == nil ? "local" : "shared",
                ]
            }
            return result
        }
        guard let edit = args["edit"] as? Object, let patch = edit["patch"] as? [String: String],
            !patch.isEmpty
        else { throw AgentError.invalid }
        let id = try edit.uuid("actionId")
        guard let index = config.actions.firstIndex(where: { $0.id == id }) else { throw AgentError.missing }
        let previous = config.actions[index]
        let shared = previous.sharedTarget != nil
        guard previous.supportsAgentText else { throw AgentError.invalid }
        var updated = config
        var action = previous
        action.name = patch["name"] ?? previous.name
        action.template = patch["template"] ?? previous.template
        action.systemPrompt = patch["instructions"] ?? previous.systemPrompt
        if let target = patch["presetId"] {
            guard let uuid = UUID(uuidString: target),
                config.presets.contains(where: { $0.id == uuid && $0.capability == .write })
            else { throw AgentError.missing }
            action.presetID = uuid
        }
        guard action != previous, action.name.utf16.count <= 80, action.systemPrompt.utf8.count <= 32768
        else { throw AgentError.invalid }
        updated.actions[index] = action
        do { try updated.validate() } catch { throw AgentError.invalid }
        func fields(_ action: Action) -> [String: String] {
            [
                "name": action.name, "instructions": action.systemPrompt, "template": action.template,
                "presetId": action.presetID.wireID,
            ]
        }
        let old = fields(previous)
        let updatedFields = fields(action)
        let changes = patch.keys.sorted().compactMap { field -> [String: String]? in
            guard let before = old[field], let after = updatedFields[field], before != after else {
                return nil
            }
            return ["field": field, "before": before, "after": after]
        }
        let review = try revision(
            [pair.revision.wireID, try object(JSONEncoder().encode(config)), edit] as [Any])
        var proposal: Object = [
            "scope": shared ? "shared" : "local", "subject": previous.name, "changes": changes,
        ]
        if op == .settingsPreview {
            proposal["review"] = review
            return proposal
        }
        guard pair.grants.contains(shared ? .editSharedActions : .editSettings) else {
            throw AgentError.denied
        }
        guard review == args["review"] as? String else { throw AgentError.changed }
        guard !model.configurationLocked, !model.showSettings,
            !model.lookup.hasRetainedDraft || model.lookup.selectedActionID != id
        else { throw AgentError.busy }
        do { try model.saveConfiguration(updated) } catch { throw AgentError.unknown }
        guard try model.readCurrentConfiguration().actions.contains(action) else { throw AgentError.unknown }
        proposal["saved"] = true
        return proposal
    }
}
