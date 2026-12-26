import SwiftUI

struct SettingsView: View {
    @ObservedObject var model: AppModel
    @FocusState private var focusedSection: SettingsSection?
    @State var configurationEditor = ConfigurationEditor()
    @State private var connectionDirty = false
    private var hasUnsavedChanges: Bool { configurationEditor.hasUnsavedChanges || connectionDirty }
    @State private var confirmDiscard = false
    @State var showsShortcuts = false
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
                    if model.settingsSection == .models && preset.id == configurationEditor.preset?.id {
                        return false
                    }
                    guard let catalog = model.session.checks.report(preset.connectionKey)?.catalog,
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
                        model.settingsSection = .models
                    }.buttonStyle(SettingsButtonStyle())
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
                if model.settingsSection == .preferences && showsShortcuts {
                    VStack(alignment: .leading) {
                        Button("Back to Preferences") { showsShortcuts = false }.padding(.leading, 24)
                            .padding(.top, 16)
                        ShortcutSettingsView(model: model)
                    }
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
    private var isConfiguration: Bool { [.models, .actions].contains(model.settingsSection) }

    private func hasUnsavedChanges(in section: SettingsSection) -> Bool {
        switch section {
        case .actions: configurationEditor.actionIsDirty
        case .models: configurationEditor.presetIsDirty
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
            HStack(spacing: 4) {
                ForEach(SettingsSection.allCases, id: \.self) { section in
                    let selected = model.settingsSection == section
                    let dirty = hasUnsavedChanges(in: section)
                    FullRowButton {
                        showsShortcuts = false
                        model.settingsSection = section
                    } label: {
                        Text(section.title).font(AppStyle.control)
                            .frame(width: 104, height: 34)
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
                    .focused($focusedSection, equals: section)
                    .accessibilityIdentifier("settings-\(section.rawValue)")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityValue(dirty ? "Unsaved edits" : "")
                }
            }
            // Plain macOS buttons can retain the first keyboard target after a mouse click.
            .onChange(of: model.settingsSection, initial: true) { _, section in
                if NSApp.isFullKeyboardAccessEnabled || focusedSection != nil {
                    focusedSection = section
                }
            }
        }
        .padding(.horizontal, 22).frame(height: 60)
    }

    private var preferencesBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            SettingsPageHeader("Preferences").padding(.bottom, 14)
            Toggle(isOn: $model.minimumMode) {
                SettingsRowLabel(name: ControlSymbol.minMode.label, icon: ControlSymbol.minMode.systemImage)
            }
            .toggleStyle(.switch).frame(minHeight: SettingsRowLabel.height)
            .help("Hide secondary guidance")
            Divider()
            SettingsDestination(
                name: "History file",
                value: model.historyFileForFinder == nil ? "History file unavailable" : "",
                icon: NativeSymbol.historyFile.rawValue, trailing: .finder,
                help: "Show history file in Finder"
            ) {
                model.showHistoryFileInFinder()
            }.disabled(model.historyFileForFinder == nil)
            Divider()
            SettingsDestination(
                name: ControlSymbol.shortcuts.label, value: "", icon: ControlSymbol.shortcuts.systemImage
            ) {
                showsShortcuts = true
            }
            if let agents = model.agents {
                Divider()
                AgentAccessView(access: agents) {
                    if !hasUnsavedChanges { dismiss() }
                }
            }
            Text(versionLabel).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .textSelection(.enabled).padding(.top, 16)
                .accessibilityLabel(versionLabel).accessibilityIdentifier("ez-version")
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
