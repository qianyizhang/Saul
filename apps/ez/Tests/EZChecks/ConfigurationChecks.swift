import Foundation
import SaulConnectionCoordination
import SaulNativeValues
import SaulTestSupport

@testable import EZCore

@MainActor func configurationChecks() -> [CheckCase] {
    [
        CheckCase("configuration: the writer rejects unexpected parent aliases") { directory in
            let root = directory.resolvingSymlinksInPath()
            let target = root.appendingPathComponent("target", isDirectory: true)
            let alias = root.appendingPathComponent("alias", isDirectory: true)
            try FileManager.default.createDirectory(at: target, withIntermediateDirectories: false)
            try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: target)
            let shared = SharedPresetsStore(url: alias.appendingPathComponent("settings.json"))
            try expectThrows(ConnectionCoordination.SettingsLockError.self) {
                try shared.saveAppSection("configuration", value: [:], revision: 0)
            }
            try expectEqual(
                try FileManager.default.contentsOfDirectory(atPath: target.path), [], "Alias was used")
            let canonical = SharedPresetsStore(url: target.appendingPathComponent("settings.json"))
            try expectEqual(
                try canonical.saveAppSection("configuration", value: [:], revision: 0), 1,
                "The canonical settings path should remain usable")
        },
        CheckCase("configuration: removing a shared preset checks both apps and stages rebinds atomically") {
            directory in
            let shared = SharedPresetsStore(url: directory.appendingPathComponent("settings.json"))
            let store = ConfigurationStore(directory: directory.appendingPathComponent("ez"), shared: shared)
            let current = ModelPreset(name: "Current", model: "fixture", effort: "low", fast: false)
            let replacement = ModelPreset(name: "mid", model: "fixture", effort: "medium", fast: false)
            var settings = Configuration(presets: [current, replacement])
            settings.actions = [Action(name: "Define", presetID: current.id, template: "{{text}}")]
            var draft = try store.save(settings)
            let initial = try Data(contentsOf: shared.url)
            guard var document = try JSONSerialization.jsonObject(with: initial) as? [String: Any],
                var apps = document["apps"] as? [String: Any]
            else { throw EZError("Expected both apps in the settings fixture.") }
            func setLookupPreset(_ id: UUID) throws {
                apps["saul"] = [
                    "settings": [
                        "revision": 1,
                        "value": [
                            "configuration": [
                                "recipes": [
                                    ["name": "Lookup", "presetId": id.uuidString.lowercased()]
                                ]
                            ]
                        ],
                    ]
                ]
                document["apps"] = apps
                try JSONSerialization.data(withJSONObject: document).write(to: shared.url)
            }
            try setLookupPreset(current.id)
            draft.presets = [replacement]
            let error = try expectThrows(EZError.self) { try store.save(draft) }
            try expect(error.localizedDescription.contains("Lookup (Saul), Define (EZ)"), "Missing usages")
            draft.actions[0].presetID = replacement.id
            let before = try Data(contentsOf: shared.url)
            let other = try expectThrows(EZError.self) { try store.save(draft) }
            try expect(other.localizedDescription.contains("Lookup (Saul)"), "Saul reference was missed")
            try expectEqual(try Data(contentsOf: shared.url), before, "Rejected removal partially saved")
            try setLookupPreset(replacement.id)
            let saved = try store.save(draft)
            try expectEqual(saved.presets, [replacement], "Unreferenced preset was not removed")
            try expectEqual(saved.actions[0].presetID, replacement.id, "Rebind was not saved")
        },
        CheckCase("configuration: whole saves reject either stale revision without partial changes") {
            directory in
            let shared = SharedPresetsStore(url: directory.appendingPathComponent("settings.json"))
            try Data("{\"future\":7,\"apps\":{\"saul\":{\"future\":true}}}".utf8).write(to: shared.url)
            let store = ConfigurationStore(directory: directory.appendingPathComponent("ez"), shared: shared)
            let initial = Configuration.starters(model: "fixture", effort: "low", fast: false)
            let saved = try store.save(initial)
            try expectEqual(try store.load(), saved, "Save did not return the acknowledged settings")
            var updated = saved
            updated.actions[0].name = "Rename without reloading"
            let committed = try store.save(updated)
            try expectEqual(
                committed.sharedPresetRevision, (saved.sharedPresetRevision ?? 0) + 1,
                "Save did not advance library revision")
            try expectEqual(try store.load(), committed, "Acknowledged revision cannot serve the next edit")
            var draft = committed
            let original = try Data(contentsOf: shared.url)
            draft.sharedPresetRevision = 0
            try expectThrows(EZError.self) { try store.save(draft) }
            try expectEqual(
                try Data(contentsOf: shared.url), original, "Preset conflict partially saved the app scope")
            draft = try store.load()!
            _ = try shared.saveAppSection(
                "configuration", value: ["actions": []],
                revision: shared.readAppSection("configuration").revision)
            let concurrent = try Data(contentsOf: shared.url)
            try expectThrows(EZError.self) { try store.save(draft) }
            try expectEqual(
                try Data(contentsOf: shared.url), concurrent, "Scope conflict partially saved presets")
            let json = try JSONSerialization.jsonObject(with: concurrent) as? [String: Any]
            try expectEqual(json?["future"] as? Int, 7, "Unknown root field lost")
            let saul = (json?["apps"] as? [String: Any])?["saul"] as? [String: Any]
            try expectEqual(saul?["future"] as? Bool, true, "Sibling app scope lost")
        },
        CheckCase("configuration: documented examples load in the native production store") { directory in
            for name in ["config.example.json", "contracts/fixtures/config.calls.json"] {
                let source = URL(fileURLWithPath: #filePath)
                    .deletingLastPathComponent().appendingPathComponent("../../../../" + name)
                    .standardizedFileURL
                let sharedURL = directory.appendingPathComponent("settings.json")
                try Data(contentsOf: source).write(to: sharedURL)
                let shared = SharedPresetsStore(url: sharedURL)
                let store = ConfigurationStore(
                    directory: directory.appendingPathComponent("ez"), shared: shared)
                let loaded = try store.load()!
                try expectEqual(loaded.presets.count, 2, "Example model presets were not loaded")
                try expectEqual(loaded.actions.first?.name, "Explain", "Example action was not loaded")
                let original = try Data(contentsOf: sharedURL)
                let before = try JSONSerialization.jsonObject(with: original) as? [String: Any]
                try store.save(loaded)
                let after =
                    try JSONSerialization.jsonObject(with: Data(contentsOf: sharedURL)) as? [String: Any]
                guard let oldApps = before?["apps"] as? [String: Any],
                    let newApps = after?["apps"] as? [String: Any],
                    let oldScope = oldApps["saul"], let newScope = newApps["saul"]
                else { throw EZError("Example app scopes missing") }
                let oldSaul = try JSONSerialization.data(
                    withJSONObject: oldScope, options: .sortedKeys)
                let newSaul = try JSONSerialization.data(
                    withJSONObject: newScope, options: .sortedKeys)
                try expectEqual(oldSaul, newSaul, "Saving EZ changed Saul's scope")
            }
        },
        CheckCase("configuration: shared presets ignore standalone files and reject stale edits") {
            directory in
            let shared = SharedPresetsStore(url: directory.appendingPathComponent("settings.json"))
            try Data("{\"appearance\":{\"theme\":\"dark\"}}".utf8).write(to: shared.url)
            let local = ConfigurationStore(directory: directory.appendingPathComponent("ez"))
            let config = Configuration.starters(model: "fixture", effort: "low", fast: false)
            try local.save(config)
            let ez = ConfigurationStore(directory: directory.appendingPathComponent("ez"), shared: shared)
            try expect(try ez.load() == nil, "Read obsolete standalone settings")
            var loaded = try ez.save(config)
            try expectEqual(loaded.presets, config.presets, "Save changed preset identity")
            try FileManager.default.removeItem(at: local.url)
            try expectEqual(
                try ez.load()!.actions, config.actions, "Scoped actions depended on the legacy file")
            let competing = ConfigurationStore(
                directory: directory.appendingPathComponent("ez"), shared: shared)
            let stale = try competing.load()!
            try ez.save(try ez.load()!)
            let modelsBeforeConflict = try shared.read()
            try expectThrows(EZError.self) { try competing.save(stale) }
            try expectEqual(
                try shared.read().revision, modelsBeforeConflict.revision,
                "Stale scoped save changed shared model presets")
            loaded = try ez.load()!
            let oldRevision = loaded.sharedPresetRevision!
            var changed = loaded.presets
            changed[0].name = "Edited in Saul"
            let saved = try shared.save(changed, revision: oldRevision)
            loaded.presets[0].effort = "high"
            try expectThrows(EZError.self) { try ez.save(loaded) }
            try expectEqual(try ez.load()!.presets[0].name, "Edited in Saul", "Other app edit was lost")
            // An older writer can leave missing references. Loading keeps them repairable.
            guard
                var external = try JSONSerialization.jsonObject(with: Data(contentsOf: shared.url))
                    as? [String: Any],
                var library = external["modelPresets"] as? [String: Any]
            else { throw EZError("Expected a shared preset library in the fixture.") }
            library["presets"] = []
            library["revision"] = saved.revision + 1
            external["modelPresets"] = library
            try JSONSerialization.data(withJSONObject: external).write(to: shared.url)
            try expect(try ez.load()!.presets.isEmpty, "Deleted shared presets were reimported")
            var repaired = try ez.load()!
            repaired.presets = [ModelPreset(name: "Replacement", model: "fixture", effort: "", fast: false)]
            try ez.save(repaired)
            try expectEqual(
                try ez.load()!.presets[0].name, "Replacement", "Missing action references blocked recovery")
            let document =
                try JSONSerialization.jsonObject(with: Data(contentsOf: shared.url)) as? [String: Any]
            try expectEqual(
                (document?["appearance"] as? [String: String])?["theme"], "dark",
                "Other settings were overwritten")
        },
        CheckCase("configuration: configuration round trip, empty collections, and reference validation") {
            directory in
            let f = RecipeFixture()
            let preset = f.preset
            let action = f.action

            let store = ConfigurationStore(directory: directory.appendingPathComponent("config"))
            try expect(try store.load() == nil, "Missing config should be distinct from empty")
            var config = Configuration(presets: [preset], actions: [action])
            try store.save(config)
            try expect(try store.load() == config, "Configuration did not round trip")
            let attributes = try FileManager.default.attributesOfItem(atPath: store.url.path)
            try expect(
                (attributes[.posixPermissions] as? NSNumber)?.intValue == 0o600,
                "Configuration is not owner-only"
            )
            config.presets = []
            try expectThrows(EZError.self) { try store.save(config) }
            config = Configuration()
            try store.save(config)
            try expect(try store.load() == Configuration(), "Removed starters must not reappear")
            let duplicate = ModelPreset(name: " LIT ", model: "fixture", effort: "low", fast: false)
            try expectThrows(EZError.self) { try Configuration(presets: [preset, duplicate]).validate() }
        },
        CheckCase("configuration: configuration corruption and failed saves preserve previous bytes") {
            directory in
            let f = RecipeFixture()
            let preset = f.preset
            let action = f.action

            let store = ConfigurationStore(directory: directory.appendingPathComponent("config-failure"))
            let config = Configuration(presets: [preset], actions: [action])
            try store.save(config)
            let original = try Data(contentsOf: store.url)
            var invalid = config
            invalid.actions[0].template = "{{unfinished"
            try expectThrows(EZError.self) { try store.save(invalid) }
            try expect(try Data(contentsOf: store.url) == original, "Rejected save overwrote configuration")
            let broken = Data("{broken".utf8)
            try broken.write(to: store.url)
            try expectThrows(DecodingError.self) { _ = try store.load() }
            try expect(try Data(contentsOf: store.url) == broken, "Loading corruption rewrote bytes")
            let blockedDirectory = directory.appendingPathComponent("config-blocked")
            try Data("file".utf8).write(to: blockedDirectory)
            try expectThrows(NSError.self, matching: isFileError) {
                try ConfigurationStore(directory: blockedDirectory).save(config)
            }
        },
    ]
}
