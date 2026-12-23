import Foundation
import SaulConnectionCoordination
import SaulNativeValues

/// Shared connection/preset configuration. Secrets stay with their credential owner.
public final class SharedPresetsStore {
    public let url: URL
    public init(url: URL = SharedSettingsDocument.defaultURL) { self.url = url }

    private func update<T>(fence: ConnectionFence? = nil, _ change: (inout [String: Any]) throws -> T) throws
        -> T
    {
        try ConnectionCoordination(settingsURL: url).withSettingsTransaction(origin: "ez", fence: fence) {
            if let kind = try? FileManager.default.attributesOfItem(atPath: url.path)[.type],
                kind as? FileAttributeType != .typeRegular
            {
                throw EZError("Settings paths must be regular files.")
            }
            var document = try ConnectionSettingsMigration.document(SharedSettingsDocument.load(at: url))
            let before = try SharedSettingsDocument.library(document).connections
            let result = try change(&document)
            let after = try SharedSettingsDocument.library(document).connections
            return (
                before, after,
                {
                    try self.writeDocument(document)
                    return result
                }
            )
        }
    }

    private func readDocument() throws -> [String: Any] {
        let original = try SharedSettingsDocument.load(at: url)
        let upgraded = try ConnectionSettingsMigration.document(original)
        if NSDictionary(dictionary: original).isEqual(to: upgraded) { return original }
        return try update { $0 }
    }
    public func readAppSection(_ section: String) throws -> (revision: Int, value: [String: Any]?) {
        try appSection(readDocument(), section)
    }
    func configurationSnapshot() throws -> (
        revision: Int, value: [String: Any]?, library: SharedPresets, actions: [Action]
    ) {
        let document = try readDocument()
        let scope = try appSection(document, "configuration")
        return (
            scope.revision, scope.value, try SharedSettingsDocument.library(document),
            try ActionSection.read(document).map(\.action)
        )
    }

    private func appSection(_ document: [String: Any], _ section: String, app: String = "ez") throws -> (
        revision: Int, value: [String: Any]?
    ) {
        guard let rawApps = document["apps"] else { return (0, nil) }
        guard let apps = rawApps as? [String: Any] else { throw EZError("Invalid app settings.") }
        guard let rawApp = apps[app] else { return (0, nil) }
        guard let sections = rawApp as? [String: Any] else {
            throw EZError(app == "ez" ? "Invalid EZ settings." : "Invalid Saul settings.")
        }
        guard let raw = sections[section] else { return (0, nil) }
        guard let saved = raw as? [String: Any], let revision = saved["revision"] as? Int,
            revision >= 0, let value = saved["value"] as? [String: Any]
        else { throw EZError("Invalid scoped settings. Original file preserved.") }
        return (revision, value)
    }
    @discardableResult public func saveAppSection(_ section: String, value: [String: Any], revision: Int)
        throws -> Int
    {
        try update { document in
            try setAppSection(&document, section, value: value, revision: revision)
        }
    }
    private func setAppSection(
        _ document: inout [String: Any], _ section: String, value: [String: Any], revision: Int
    ) throws -> Int {
        guard try appSection(document, section).revision == revision else {
            throw EZError("EZ settings changed. Reload before saving again.")
        }
        var apps = document["apps"] as? [String: Any] ?? [:]
        var ez = apps["ez"] as? [String: Any] ?? [:]
        ez[section] = ["revision": revision + 1, "value": value]
        apps["ez"] = ez
        document["apps"] = apps
        return revision + 1
    }
    private func writeDocument(_ document: [String: Any]) throws {
        let data = try JSONSerialization.data(
            withJSONObject: document, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        do {
            try AtomicFile.write(data, to: url)
        } catch AtomicFile.Failure.staging {
            throw EZError("Cannot stage configuration. Previous settings are preserved.")
        } catch AtomicFile.Failure.replacing {
            throw EZError("Cannot replace configuration. Previous settings are preserved.")
        }
    }
    public func read() throws -> SharedPresets {
        try SharedSettingsDocument.library(readDocument())
    }
    public func save(_ presets: [ModelPreset], revision: Int, connections: [ConnectionDefinition]? = nil)
        throws
        -> SharedPresets
    {
        try update { document in
            try setPresets(&document, presets, revision: revision, connections: connections)
        }
    }
    private func setPresets(
        _ document: inout [String: Any], _ presets: [ModelPreset], revision: Int,
        connections: [ConnectionDefinition]?
    ) throws -> SharedPresets {
        try SharedSettingsDocument.validate(presets)
        let current = try SharedSettingsDocument.library(document)
        guard current.revision == revision else {
            throw EZError(
                "Shared presets changed in the other app. Reload saved settings before saving again.")
        }
        let removed = Set(current.presets.map(\.id)).subtracting(presets.map(\.id))
        if !removed.isEmpty {
            let saul = try appSection(document, "settings", app: "saul").value
            let reading = saul?["configuration"] as? [String: Any]
            let ez = try appSection(document, "configuration").value
            let calls = try appSection(document, "calls", app: "saul").value
            let callRefs =
                (calls?["library"] as? [Any] ?? []) + [
                    ["name": "Summarize", "presetId": calls?["builtinPresetId"] as? String ?? ""]
                ]
            var references = [
                (app: "Calls", recipes: callRefs as Any?, key: "presetId"),
                (app: "Saul", recipes: reading?["recipes"], key: "presetId"),
                (app: "EZ", recipes: ez?["recipes"], key: "presetID"),
            ].flatMap { source in
                (source.recipes as? [Any] ?? []).compactMap { (value: Any) -> String? in
                    guard let recipe = value as? [String: Any],
                        let id = (recipe[source.key] as? String).flatMap(UUID.init(uuidString:)),
                        removed.contains(id)
                    else { return nil }
                    return "\(recipe["name"] as? String ?? "Action") (\(source.app))"
                }
            }
            references += try ActionSection.read(document).filter {
                $0.target.kind == .model && removed.contains($0.target.presetId)
            }.map { $0.name + " (Shared)" }
            if !references.isEmpty {
                throw EZError(
                    "Choose a replacement preset for \(references.joined(separator: ", ")) before removing the shared preset."
                )
            }
        }
        let definitions = connections ?? current.connections
        try ConnectionDefinition.validate(definitions)
        let deleted = Set(current.connections.map(\.key)).subtracting(definitions.map(\.key))
        guard !presets.contains(where: { deleted.contains($0.connectionKey) }) else {
            throw EZError("Move the presets that use this connection before deleting it.")
        }
        if !deleted.isEmpty,
            let saul = (document["apps"] as? [String: Any])?["saul"] as? [String: Any],
            let settings = saul["settings"] as? [String: Any],
            let value = settings["value"] as? [String: Any],
            let configuration = value["configuration"] as? [String: Any],
            let local = configuration["presets"] as? [[String: Any]],
            local.contains(where: { ($0["connectionKey"] as? String).map(deleted.contains) == true })
        {
            throw EZError("Move the browser-local presets in Saul before deleting this connection.")
        }
        for existing in current.connections {
            guard let next = definitions.first(where: { $0.key == existing.key }) else { continue }
            guard next.kind == existing.kind,
                existing.accountId == nil || next.accountId == existing.accountId,
                existing.kind != .openAIAPI || next.endpoint == existing.endpoint
            else {
                throw EZError("A connection cannot change its account or endpoint. Add another connection.")
            }
        }
        let saved = SharedPresets(revision: revision + 1, presets: presets, connections: definitions)
        var section = document["modelPresets"] as? [String: Any] ?? [:]
        let fields =
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(saved)) as? [String: Any] ?? [:]
        section.merge(fields) { _, new in new }
        document["modelPresets"] = section
        return saved
    }
    public func migrate(_ presets: [ModelPreset], connections: [ConnectionDefinition]? = nil) throws
        -> SharedPresets
    {
        try update { document in try importPresets(&document, presets, connections: connections) }
    }
    private func importPresets(
        _ document: inout [String: Any], _ presets: [ModelPreset], connections: [ConnectionDefinition]?
    ) throws -> SharedPresets {
        let current = try SharedSettingsDocument.library(document)
        var imported = current.presets
        for var preset in presets where !imported.contains(where: { $0.id == preset.id }) {
            let original = preset.name
            var suffix = 2
            while imported.contains(where: {
                $0.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                    == preset.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            }) {
                preset.name = "\(original.prefix(65)) (\(suffix))"
                suffix += 1
            }
            imported.append(preset)
        }
        let owned = (document["modelPresets"] as? [String: Any])?["connections"] != nil
        let definitions = owned ? current.connections : (connections ?? current.connections)
        try ConnectionDefinition.validate(definitions)
        return try imported == current.presets && definitions == current.connections && owned
            ? current
            : setPresets(&document, imported, revision: current.revision, connections: definitions)
    }
    func saveConfiguration(_ configuration: Configuration, scopedRevision: Int, fence: ConnectionFence?)
        throws -> (
            scopedRevision: Int, library: SharedPresets
        )
    {
        try update(fence: fence) { document in
            var local = configuration
            local.actions.removeAll { $0.sharedTarget != nil }
            guard
                var value = try JSONSerialization.jsonObject(with: JSONEncoder().encode(local))
                    as? [String: Any]
            else {
                throw EZError("Configuration must be an object.")
            }
            for key in ["presets", "connections", "sharedPresetRevision"] { value.removeValue(forKey: key) }
            let savedScope = try setAppSection(
                &document, "configuration", value: value, revision: scopedRevision)
            let library: SharedPresets
            if let revision = configuration.sharedPresetRevision {
                try ActionSection.save(configuration, in: &document)
                library = try setPresets(
                    &document, configuration.presets, revision: revision,
                    connections: configuration.connections)
            } else {
                library = try importPresets(
                    &document, configuration.presets, connections: configuration.connections)
            }
            return (savedScope, library)
        }
    }
}
