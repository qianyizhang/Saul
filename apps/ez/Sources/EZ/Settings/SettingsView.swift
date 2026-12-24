import SwiftUI

struct SettingsView: View {
    @ObservedObject var model: AppModel
    @State private var configurationEditor = ConfigurationEditor()
    @State private var connectionDirty = false
    private var hasUnsavedChanges: Bool { configurationEditor.hasUnsavedChanges || connectionDirty }
    @State private var confirmDiscard = false
    @Environment(\.dismiss) private var dismiss
    private var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "Development"
    }
    private var build: String? {
        guard let url = Bundle.main.url(forResource: "build-info", withExtension: "json"),
            let data = try? Data(contentsOf: url),
            let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let identity = value["build"] as? String, identity.count == 64
        else { return nil }
        return String(identity.prefix(12))
    }
    private var versionLabel: String {
        "Version \(version)" + (build.map { " · Build \($0)" } ?? "")
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Settings").font(AppStyle.subject)
                Spacer()
                Button("Done") {
                    if hasUnsavedChanges { confirmDiscard = true } else { dismiss() }
                }.buttonStyle(SettingsButtonStyle()).keyboardShortcut(.cancelAction)
            }.padding(22)
            ForEach(
                model.configuration.presets.filter { preset in
                    if model.settingsSection == .configuration && preset.id == configurationEditor.preset?.id
                    {
                        return false
                    }
                    guard let catalog = model.connectionCatalog(preset.connectionKey),
                        catalog.fetchedAt > 0,
                        !preset.model.isEmpty
                    else { return false }
                    return !catalog.models.contains { $0.id == preset.model }
                }.prefix(1)
            ) { preset in
                HStack {
                    Text("‘\(preset.name)’: model ‘\(preset.model)’ is no longer available.")
                        .foregroundStyle(DesignTokens.danger)
                    Spacer()
                    Button("Edit preset") {
                        model.settingsPresetID = preset.id
                        model.settingsSection = .configuration
                    }.buttonStyle(SettingsButtonStyle())
                }.padding(.horizontal, 22).padding(.bottom, 8)
            }
            Divider()
            HStack(alignment: .top, spacing: 0) {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(SettingsSection.allCases, id: \.self) { section in
                        FullRowButton {
                            model.settingsSection = section
                        } label: {
                            HStack {
                                Text(section.title)
                                Spacer(minLength: 4)
                                if hasUnsavedChanges(in: section) {
                                    Circle().fill(DesignTokens.warning).frame(width: 6, height: 6)
                                        .accessibilityHidden(true)
                                }
                            }.notebookRow(selected: model.settingsSection == section)
                        }
                        .accessibilityAddTraits(model.settingsSection == section ? .isSelected : [])
                        .accessibilityValue(hasUnsavedChanges(in: section) ? "Unsaved edits" : "")
                    }
                    Spacer()
                }.padding(12).frame(width: 150)
                Divider()
                ZStack {
                    // One mounted owner keeps both drafts when navigating between tasks.
                    ConfigurationView(model: model, edits: $configurationEditor)
                        .opacity(isConfiguration ? 1 : 0)
                        .allowsHitTesting(isConfiguration)
                        .disabled(!isConfiguration)
                        .accessibilityHidden(!isConfiguration)
                    ConnectionsView(
                        model: model, hasUnsavedChanges: $connectionDirty,
                        visible: model.settingsSection == .connections,
                        otherDraftIsDirty: configurationEditor.hasUnsavedChanges
                    )
                    .opacity(model.settingsSection == .connections ? 1 : 0)
                    .allowsHitTesting(model.settingsSection == .connections)
                    .disabled(model.settingsSection != .connections)
                    .accessibilityHidden(model.settingsSection != .connections)
                    if model.settingsSection == .shortcuts {
                        ShortcutSettingsView(model: model)

                    } else if model.settingsSection == .overview {
                        overviewBody
                    } else if model.settingsSection == .preferences {
                        preferencesBody
                    }
                }
            }
            if hasUnsavedChanges {
                Divider()
                Text("Unsaved edits").font(AppStyle.caption).foregroundStyle(DesignTokens.warning)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 22).padding(.vertical, 8)
            }
        }.frame(width: 880, height: 720).tint(AppStyle.accent)
            .onChange(of: model.configuration.presets) { _, _ in
                configurationEditor.syncSavedPreset(model.configuration)
            }
            .labelStyle(EverydayLabelStyle(minimum: model.minimumMode))
            .disclosureGroupStyle(FullRowDisclosureStyle())
            .task {
                for connection in model.configuration.connections {
                    guard !Task.isCancelled else { return }
                    await model.refreshConnection(connection)
                }
            }
            .interactiveDismissDisabled(hasUnsavedChanges)
            .alert("Discard unsaved edits?", isPresented: $confirmDiscard) {
                Button("Keep", role: .cancel) {}
                Button("Discard", role: .destructive) { dismiss() }
            } message: {
                Text(
                    "Your connection, preset or action has unsaved edits. Return to its editor to save them before closing."
                )
            }
    }
    private var isConfiguration: Bool { [.configuration, .actions].contains(model.settingsSection) }

    private func hasUnsavedChanges(in section: SettingsSection) -> Bool {
        switch section {
        case .actions: configurationEditor.actionIsDirty
        case .configuration: configurationEditor.presetIsDirty
        case .connections: connectionDirty
        default: false
        }
    }

    private var overviewBody: some View {
        VStack(alignment: .leading, spacing: 22) {
            SettingsPageHeader("Overview")
            Text(versionLabel).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .textSelection(.enabled)
                .accessibilityLabel(versionLabel)
                .accessibilityIdentifier("ez-version")
            overviewRow(
                "Action", value: model.lookup.currentAction?.name ?? "Unavailable", destination: .actions)
            overviewRow(
                "Model Preset", value: model.lookup.currentPreset?.name ?? "Unavailable",
                destination: .configuration)
            overviewRow(
                "Connection", value: model.lookup.currentConnection?.name ?? "Unavailable",
                destination: .connections
            )
            Spacer()
        }.padding(24).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func overviewRow(_ label: String, value: String, destination: SettingsSection)
        -> some View
    {
        Button {
            model.settingsSection = destination
        } label: {
            HStack {
                Text(label)
                Spacer()
                Text(value).foregroundStyle(.secondary)
                NativeSymbol.chevronRight.image.accessibilityHidden(true)
            }
            .padding(.vertical, 12).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private var preferencesBody: some View {
        VStack(alignment: .leading, spacing: 18) {
            SettingsPageHeader("Preferences")
            Button("History file") { model.showHistoryFileInFinder() }
                .help("Show history file in Finder").accessibilityLabel("Show history file in Finder")
                .disabled(model.historyFileForFinder == nil)
            if model.historyFileForFinder == nil {
                Text("History file unavailable").font(AppStyle.caption).foregroundStyle(
                    AppStyle.secondaryText)
            }
            Toggle("Min Mode", isOn: $model.minimumMode).toggleStyle(.switch)
                .help("Hide secondary labels and descriptions.")
            DisclosureGroup("Credential helper") {
                VStack(alignment: .leading, spacing: 10) {
                    if !model.minimumMode {
                        Text("Manages shared sign-in and API keys.")
                            .font(AppStyle.caption)
                    }
                    Button(model.sharedCredentialsConnected ? "Disconnect helper" : "Connect helper") {
                        if model.sharedCredentialsConnected {
                            model.disconnectCredentials()
                        } else {
                            Task { await model.connectCredentials() }
                        }
                    }
                }.padding(.top, 8)
            }
            if let agents = model.agents {
                AgentAccessView(access: agents) {
                    // Return to the draft in one step, but never discard another editor's work.
                    if !hasUnsavedChanges { dismiss() }
                }
            }
            Spacer()
        }.padding(24).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

}
