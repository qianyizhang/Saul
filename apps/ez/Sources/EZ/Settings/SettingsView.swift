import SwiftUI

struct SettingsView: View {
    @ObservedObject var model: AppModel
    @State private var configurationEditor = ConfigurationEditor()
    @State private var connectionDirty = false
    private var hasUnsavedChanges: Bool { configurationEditor.hasUnsavedChanges || connectionDirty }
    @State private var confirmDiscard = false
    @State private var showsHelper = false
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
            toolbar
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
                    CommandButton(.edit, "Edit preset") {
                        model.settingsPresetID = preset.id
                        model.settingsSection = .configuration
                    }.buttonStyle(SettingsButtonStyle(iconOnly: model.minimumMode))
                }.padding(.horizontal, 22).padding(.bottom, 8)
            }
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
            .iconPresentation(model.minimumMode)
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

    private var toolbar: some View {
        ZStack {
            HStack {
                Text("Settings").font(.system(size: 16, weight: .semibold))
                Spacer()
                CommandButton(.close, "Done") {
                    if hasUnsavedChanges { confirmDiscard = true } else { dismiss() }
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.cancelAction)
            }
            HStack(spacing: model.minimumMode ? 10 : 4) {
                ForEach(SettingsSection.allCases, id: \.self) { section in
                    let selected = model.settingsSection == section
                    let dirty = hasUnsavedChanges(in: section)
                    FullRowButton {
                        model.settingsSection = section
                    } label: {
                        ControlLabel(symbol: section.symbol, iconOnly: model.minimumMode)
                            .frame(minWidth: model.minimumMode ? 26 : nil, minHeight: 38)
                            .notebookRow(selected: selected)
                            .foregroundStyle(selected ? DesignTokens.ink : AppStyle.secondaryText)
                            .overlay(alignment: .bottom) {
                                if selected { Capsule().fill(AppStyle.accent).frame(width: 20, height: 2) }
                            }
                            .overlay(alignment: .topTrailing) {
                                if dirty {
                                    Circle().fill(DesignTokens.warning).frame(width: 6, height: 6)
                                        .accessibilityHidden(true)
                                }
                            }
                    }
                    .controlHint(section.title)
                    .accessibilityIdentifier("settings-\(section.rawValue)")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityValue(dirty ? "Unsaved edits" : "")
                }
            }
        }
        .padding(.horizontal, 22).frame(height: 60)
    }

    private var overviewBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            SettingsPageHeader("Overview").padding(.bottom, 14)
            overviewRow(
                "Action", value: model.lookup.currentAction?.name ?? "Unavailable", destination: .actions)
            Divider()
            overviewRow(
                "Model Preset", value: model.lookup.currentPreset?.name ?? "Unavailable",
                destination: .configuration)
            Divider()
            overviewRow(
                "Connection", value: model.lookup.currentConnection?.name ?? "Unavailable",
                destination: .connections)
            Text(versionLabel).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .textSelection(.enabled).padding(.top, 16)
                .accessibilityLabel(versionLabel).accessibilityIdentifier("ez-version")
            Spacer()
        }.settingsColumn()
    }

    private func overviewRow(_ label: String, value: String, destination: SettingsSection) -> some View {
        SettingsDestination(name: label, value: value, icon: destination.symbol.systemImage) {
            model.settingsSection = destination
        }
    }

    private var helperStatus: String { model.sharedCredentialsConnected ? "Connected" : "Disconnected" }

    private var preferencesBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            SettingsPageHeader("Preferences").padding(.bottom, 14)
            Toggle(isOn: $model.minimumMode) {
                HStack {
                    ControlLabel(symbol: .minMode, iconOnly: model.minimumMode)
                        .frame(minWidth: 34)
                    Spacer()
                }.contentShape(Rectangle())
            }
            .toggleStyle(.switch).frame(height: 56)
            .controlHint(ControlSymbol.minMode.label, help: "Min Mode · Hide captions and secondary guidance")
            Divider()
            SettingsDestination(
                name: "History file",
                value: model.historyFileForFinder == nil ? "History file unavailable" : "",
                icon: NativeSymbol.historyFile.rawValue, trailing: .finder,
                help: "Show history file in Finder"
            ) {
                model.showHistoryFileInFinder()
            }.disabled(model.historyFileForFinder == nil)
            SettingsDestination(
                name: "Credential helper",
                value: helperStatus,
                icon: NativeSymbol.credentials.rawValue,
                trailing: showsHelper ? .chevronDown : .chevronRight
            ) {
                showsHelper.toggle()
            }
            .accessibilityValue(helperStatus + (showsHelper ? ", Expanded" : ", Collapsed"))
            .padding(.top, 22)
            if showsHelper {
                HStack {
                    Text(
                        model.sharedCredentialsConnected
                            ? "Disconnecting EZ keeps credentials available to Saul."
                            : "Use shared sign-in and API keys from this Mac’s Keychain."
                    )
                    .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                    Spacer()
                    Button(model.sharedCredentialsConnected ? "Disconnect helper" : "Connect helper") {
                        if model.sharedCredentialsConnected {
                            model.disconnectCredentials()
                        } else {
                            Task { await model.connectCredentials() }
                        }
                    }
                }.padding(.bottom, 12)
            }
            if let agents = model.agents {
                Divider()
                AgentAccessView(access: agents) {
                    if !hasUnsavedChanges { dismiss() }
                }
            }
            Spacer()
        }.settingsColumn()
    }
}

extension View {
    fileprivate func settingsColumn() -> some View {
        frame(maxWidth: 540).padding(.horizontal, 36).padding(.top, 32)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}
