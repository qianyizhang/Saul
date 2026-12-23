import AppKit
import EZCore
import Foundation
import SaulNativeValues

extension AppModel {
    static func setupLabel(for section: SettingsSection) -> String {
        section == .preferences ? "Open Integrations" : "Open \(section.title)"
    }

    var lookupGuidance: LookupSession.ConnectionGuidance? {
        let preset = lookup.currentPreset
        if let issue = lookup.connectionGuidance(for: preset) { return issue }
        if let key = preset?.connectionKey, let warning = connectionError(key) {
            return .init(message: warning, section: .connections)
        }
        guard lookup.currentAction != nil else { return nil }
        if let configurationError { return .init(message: configurationError, section: .configuration) }
        guard let preset else {
            return .init(message: "Choose a preset in Settings → Model Presets.", section: .configuration)
        }
        guard let issue = presetIssue(preset) else { return nil }
        return .init(message: issue, section: .configuration, editPreset: true)
    }

    func refreshActiveConnection(preferred: ConnectionDefinition? = nil) {
        guard !quitting, sharedCredentialsConnected else { return }
        let historyConnection = lookup.selectedEntry.flatMap { entry in
            configuration.connections.first { $0.key == entry.presetSnapshot?.connectionKey }
        }
        connectionChecks.focus(preferred ?? historyConnection ?? lookup.currentConnection) { [weak self] in
            self?.initializeStarterPreset()
        }
    }

    func refreshConnection(_ connection: ConnectionDefinition, intent: ConnectionChecks.Intent = .passive)
        async
    {
        guard !quitting, sharedCredentialsConnected,
            configuration.connections.contains(where: { $0.matchesRoute(connection) })
        else { return }
        await connectionChecks.refresh(connection, intent: intent)
        if !Task.isCancelled && sharedCredentialsConnected { initializeStarterPreset() }
    }

    func modelsForPreset(_ preset: ModelPreset) -> [ConnectionModel] { session.modelsForPreset(preset) }
    func presetIssue(_ preset: ModelPreset) -> String? { session.presetIssue(preset, in: configuration) }
}

extension ConnectionSession {
    func modelsForPreset(_ preset: ModelPreset) -> [ConnectionModel] {
        checks.report(preset.connectionKey)?.catalog?.options(for: preset.capability) ?? []
    }
    func presetIssue(_ preset: ModelPreset, in configuration: Configuration) -> String? {
        guard let connection = configuration.connections.first(where: { $0.key == preset.connectionKey })
        else {
            return "The preset's connection is unavailable. Update the preset in Settings."
        }
        guard let catalog = checks.report(connection.key)?.catalog else {
            return checks.report(connection.key)?.error ?? "Loading models for ‘\(connection.name)’…"
        }
        if let issue = catalog.issue(model: preset.model, capability: preset.capability) { return issue }
        if connection.kind == .chatGPTPlan,
            let model = catalog.models.first(where: { $0.id == preset.model })
        {
            if !preset.effort.isEmpty && !model.efforts.contains(preset.effort) {
                return "This model no longer supports the preset's effort. Update the preset."
            }
            if preset.fast && model.fastTier == nil {
                return "Fast is unavailable for this model. Update the preset."
            }
        }
        return nil
    }
}

extension LookupSession {
    struct ConnectionGuidance {
        let message: String
        let section: SettingsSection?
        var editPreset = false
    }

    func modelsForPreset(_ preset: ModelPreset) -> [ConnectionModel] {
        connections.modelsForPreset(preset)
    }

    func presetIssue(_ preset: ModelPreset) -> String? {
        connections.presetIssue(preset, in: configuration)
    }

    private func connectionCatalog(_ key: String) -> ConnectionCatalog? {
        connections.checks.report(key)?.catalog
    }
    private func connectionStatus(_ key: String) -> ConnectionStatus? {
        connections.checks.report(key)?.status
    }
    private func connectionError(_ key: String) -> String? { connections.checks.report(key)?.error }

    var currentConnection: ConnectionDefinition? {
        configuration.connections.first { $0.key == currentPreset?.connectionKey }
    }
    func lookupPresetChoiceIssue(_ preset: ModelPreset) -> String? {
        guard let action = currentAction else { return "Choose an action first." }
        guard preset.capability != .speak else { return "Speak previews run in Settings → Model Presets." }
        guard preset.capability == action.capability else {
            return "This action needs a \(action.capability.name) preset."
        }
        guard let connection = configuration.connections.first(where: { $0.key == preset.connectionKey })
        else {
            return "The preset’s connection is unavailable. Update the preset in Settings."
        }
        if action.webSearch && connection.kind != .openAIAPI {
            return "Web search needs an OpenAI API Write preset."
        }
        guard connection.capabilities.contains(preset.capability) else {
            return "This connection does not support \(preset.capability.name)."
        }
        if preset.model.isEmpty { return "Choose a model in Settings → Model Presets." }
        // An unopened connection can load its catalog when selected. Only block on known model evidence.
        if connectionCatalog(preset.connectionKey)?.isFresh == true { return presetIssue(preset) }
        return nil
    }
    var connectionIssue: String? {
        connectionIssue(for: currentPreset)
    }
    func connectionIssue(for preset: ModelPreset?) -> String? {
        connectionGuidance(for: preset)?.message
    }
    func connectionGuidance(for preset: ModelPreset?) -> ConnectionGuidance? {
        func setup(_ message: String) -> ConnectionGuidance {
            ConnectionGuidance(message: message, section: .connections)
        }
        if !connections.connected {
            return ConnectionGuidance(
                message: "Connect to Saul in Settings → Preferences → Integrations.",
                section: .preferences)
        }
        guard let preset else { return nil }
        guard let connection = configuration.connections.first(where: { $0.key == preset.connectionKey })
        else {
            return setup("The selected preset's connection is unavailable. Open Connections.")
        }
        guard connection.capabilities.contains(preset.capability) else {
            return ConnectionGuidance(
                message:
                    "Connection ‘\(connection.name)’ cannot \(preset.capability.rawValue). Choose a compatible preset.",
                section: .configuration)
        }
        if connection.kind == .chatGPTPlan && connection.accountId == nil {
            return setup("Choose an account for this connection in Settings → Connections.")
        }
        guard let status = connectionStatus(connection.key) else {
            if let error = connectionError(connection.key) { return setup(error) }
            return ConnectionGuidance(
                message: "Checking ‘\(connection.name)’…", section: nil)
        }
        if status.connected { return nil }
        if connection.kind == .chatGPTPlan {
            if status.signedIn == false {
                return setup("Sign in to ‘\(connection.name)’ in Connections.")
            }
            if status.signedIn == true {
                return setup("Allow plan use for ‘\(connection.name)’ in Connections.")
            }
        }
        return setup("Set up ‘\(connection.name)’ in Connections.")
    }
}
