import Foundation
import SaulNativeValues

/// Only these fields cross the application boundary. Local forms and saved attempts keep their own identities.
public struct SharedAction: Codable, Equatable, Sendable {
    public struct Target: Codable, Equatable, Sendable {
        public enum Kind: String, Codable, Sendable { case model, agent }
        let kind: Kind
        let presetId: UUID
    }
    let id: UUID
    let name: String
    let instructions: String
    let template: String
    let includeContext: Bool
    let target: Target

    init?(_ item: Action) {
        guard let kind = item.sharedTarget else { return nil }
        id = item.id
        name = item.name
        instructions = item.systemPrompt
        template = item.template
        includeContext = item.includeContext ?? false
        target = Target(kind: kind, presetId: item.presetID)
    }
    var action: Action {
        var value = Action(
            id: id, name: name, presetID: target.presetId, systemPrompt: instructions, template: template)
        value.sharedTarget = target.kind
        value.includeContext = includeContext
        return value
    }
}

struct ActionSection: Codable {
    var version: Int
    var actions: [SharedAction]

    static func read(_ document: [String: Any]) throws -> [SharedAction] {
        guard let section = document["sharedActions"] else { return [] }
        guard let fields = section as? [String: Any], fields.count == 2,
            let items = fields["actions"] as? [[String: Any]],
            items.allSatisfy({ $0.count == 6 && ($0["target"] as? [String: Any])?.count == 2 })
        else { throw EZError("Unsupported shared Actions. Update both apps.") }
        let value = try JSONDecoder().decode(Self.self, from: JSONSerialization.data(withJSONObject: section))
        guard value.version == 1, value.actions.count <= 32 else {
            throw EZError("Unsupported shared Actions. Update both apps.")
        }
        return value.actions
    }

    static func save(_ configuration: Configuration, in document: inout [String: Any]) throws {
        let current = try read(document)
        let actions = configuration.actions.compactMap(SharedAction.init)
        guard actions.count <= 32 else { throw EZError("Keep at most 32 shared Actions.") }
        for item in actions where item.target.kind == .model {
            if !configuration.presets.contains(where: {
                $0.id == item.target.presetId && $0.capability == .write
            }),
                !current.contains(where: { $0.id == item.id && $0.target == item.target })
            {
                throw EZError("Choose a shared Write Model Preset for " + item.name + ".")
            }
        }
        guard current != actions else { return }
        document["sharedActions"] = try JSONSerialization.jsonObject(
            with: JSONEncoder().encode(Self(version: 1, actions: actions)))
    }
}
