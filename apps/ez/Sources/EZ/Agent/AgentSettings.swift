import EZAgent
import EZCore
import Foundation
import SaulNativeValues

extension AgentAccess {
    private func presetAvailable(_ action: Action, in config: Configuration) -> Bool {
        action.sharedTarget != .agent
            && config.presets.contains {
                $0.id == action.presetID && action.capability == $0.capability
            }
    }
    private func describe(_ action: Action, _ config: Configuration, detail: Bool) -> Object {
        var value: Object = [
            "id": action.id.wireID, "name": action.name,
            "scope": action.sharedTarget == nil ? "local" : "shared",
            "target": ["kind": action.sharedTarget?.rawValue ?? "model", "presetId": action.presetID.wireID],
            "presetAvailable": presetAvailable(action, in: config),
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
    func preflight(_ pair: AgentPair, _ model: AppModel) throws -> Object {
        var result: Object = ["integration": pair.name, "grants": pair.grantValues]
        if pair.grants.contains(.settings) {
            let config = try model.readCurrentConfiguration()
            result["actions"] = config.actions.filter(\.supportsAgentText).map { action -> Object in
                return [
                    "id": action.id.wireID, "name": action.name,
                    "scope": action.sharedTarget == nil ? "local" : "shared",
                    "presetId": action.presetID.wireID,
                    "presetAvailable": presetAvailable(action, in: config),
                ]
            }
        }
        if pair.grants.contains(.draft) {
            let lookup = model.lookup
            let blocker = draftBlocker(model)
            result["lookupView"] = lookup.lookupView.rawValue
            result["blocker"] = blocker?.code
            result["draft"] = [
                "occupied": lookup.hasRetainedDraft, "submitted": lookup.draftSubmitted,
                "ready": blocker == nil, "settingsOpen": model.showSettings, "busy": lookup.busy,
            ]
        }
        return result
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
        guard let edit = args["edit"] as? Object else { throw AgentError.invalid }
        var updated = config
        let previous: Action?
        var action: Action
        if edit["kind"] as? String == "createAction" {
            previous = nil
            action = Action(
                name: try edit.string("name"), presetID: try edit.uuid("presetId"),
                systemPrompt: edit["instructions"] as? String ?? "",
                template: edit["template"] as? String ?? "{{text}}")
            if edit["scope"] as? String == "shared" {
                guard config.sharedPresetRevision != nil,
                    config.actions.filter({ $0.sharedTarget != nil }).count < 32
                else { throw AgentError.invalid }
                action.sharedTarget = .model
                action.includeContext = false
            }
            updated.actions.append(action)
        } else {
            let id = try edit.uuid("actionId")
            guard let index = config.actions.firstIndex(where: { $0.id == id }) else {
                throw AgentError.missing
            }
            guard let patch = edit["patch"] as? [String: String], !patch.isEmpty,
                config.actions[index].supportsAgentText
            else { throw AgentError.invalid }
            action = config.actions[index]
            previous = action
            action.name = patch["name"] ?? action.name
            action.template = patch["template"] ?? action.template
            action.systemPrompt = patch["instructions"] ?? action.systemPrompt
            if let target = patch["presetId"] {
                guard let uuid = UUID(uuidString: target) else { throw AgentError.invalid }
                action.presetID = uuid
            }
            updated.actions[index] = action
        }
        let shared = action.sharedTarget != nil
        guard action != previous, action.name.utf16.count <= 80, action.systemPrompt.utf8.count <= 32768
        else { throw AgentError.invalid }
        if previous == nil || action.presetID != previous?.presetID {
            guard
                let preset = config.presets.first(where: {
                    $0.id == action.presetID && $0.capability == .write
                }),
                config.connections.contains(where: {
                    $0.key == preset.connectionKey && $0.capabilities.contains(.write)
                })
            else { throw AgentError.missing }
        }
        do { try updated.validate() } catch { throw AgentError.invalid }
        func fields(_ action: Action) -> [String: String] {
            [
                "name": action.name, "instructions": action.systemPrompt, "template": action.template,
                "presetId": action.presetID.wireID,
            ]
        }
        let old = previous.map(fields) ?? [:]
        let updatedFields = fields(action)
        let changes = updatedFields.keys.sorted().compactMap { field -> [String: String]? in
            guard let after = updatedFields[field], old[field] != after else {
                return nil
            }
            return ["field": field, "before": old[field] ?? "", "after": after]
        }
        let review = try revision(
            [pair.revision.wireID, try object(JSONEncoder().encode(config)), edit] as [Any])
        var proposal: Object = [
            "scope": shared ? "shared" : "local", "subject": previous?.name ?? action.name,
            "changes": changes,
        ]
        if op == .settingsPreview {
            proposal["review"] = review
            return proposal
        }
        let required: Grant =
            previous == nil
            ? (shared ? .createSharedActions : .createLocalActions)
            : (shared ? .editSharedActions : .editSettings)
        guard pair.grants.contains(required) else {
            throw AgentError.denied
        }
        guard review == args["review"] as? String else { throw AgentError.changed }
        guard !model.configurationLocked, !model.showSettings,
            !model.lookup.hasRetainedDraft || model.lookup.selectedActionID != action.id
        else { throw AgentError.busy }
        do { try model.saveConfiguration(updated) } catch { throw AgentError.unknown }
        guard try model.readCurrentConfiguration().actions.contains(action) else { throw AgentError.unknown }
        if previous == nil { proposal["actionId"] = action.id.wireID }
        proposal["saved"] = true
        return proposal
    }
}
