import EZCore
import SaulNativeValues
import SwiftUI

struct ActionsSettingsView: View {
    @ObservedObject var model: AppModel
    @Binding var edits: ConfigurationEditor
    @State private var showTemplate = false
    private var action: Action? {
        get { edits.action }
        nonmutating set { edits.action = newValue }
    }

    var body: some View {
        SettingsCard {
            VStack(alignment: .leading, spacing: 14) {
                SettingsPageHeader(title: "Actions") {
                    Button {
                        createAction(shared: model.configuration.sharedPresetRevision != nil)
                    } label: {
                        ControlLabel(symbol: .add, title: "Add action")
                    }.controlHint("Add action").disabled(
                        model.configurationLocked || model.configuration.presets.isEmpty)
                    if model.configuration.sharedPresetRevision != nil {
                        Button("EZ only") { createAction(shared: false) }
                            .buttonStyle(SettingsButtonStyle())
                            .disabled(model.configurationLocked || model.configuration.presets.isEmpty)
                    }
                    Spacer(minLength: 8)
                    SettingsReloadButton { edits.request(.reload, model: model) }
                }.buttonStyle(SettingsButtonStyle(iconOnly: true))
                HStack(alignment: .top, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(model.configuration.actions) { item in
                            FullRowButton {
                                selectAction(item)
                            } label: {
                                Label {
                                    Text(item.name + (item.sharedTarget == nil ? "" : " · Shared"))
                                } icon: {
                                    NativeSymbol.actionImage(named: item.symbol)
                                }
                                .labelStyle(EverydayLabelStyle(minimum: model.minimumMode))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .notebookRow(selected: action?.id == item.id)
                            }
                            .accessibilityAddTraits(action?.id == item.id ? .isSelected : [])
                        }
                        if model.configuration.actions.isEmpty {
                            Text("No actions yet").foregroundStyle(.secondary)
                        }
                    }.frame(width: 145)
                    Divider()
                    if let item = action {
                        actionEditor(item)
                    } else if !model.minimumMode {
                        Text("Add an action with a prompt and a default preset.").foregroundStyle(.secondary)
                    }
                }.disabled(model.configurationLocked)
                if let message = edits.actionMessage {
                    AppNotice(message: message, tone: edits.actionMessageTone)
                }
            }
        }
    }

    private func createAction(shared: Bool) {
        guard
            let preset = model.configuration.presets.first(where: { $0.capability == .write })
                ?? model.configuration.presets.first
        else { return }
        var new = Action(name: "New action", presetID: preset.id, template: "{{text}}")
        if shared && preset.capability == .write {
            new.sharedTarget = .model
            new.includeContext = false
        }
        selectAction(new)
    }
    private func copyAction(_ source: Action, shared: Bool) {
        var copy = source
        copy.id = UUID()
        copy.name += shared ? " (Shared)" : " (Copy)"
        if shared {
            copy.sharedTarget = .model
            copy.includeContext = false
            copy.legacyMode = nil
        }
        selectAction(copy)
    }

    private func actionEditor(_ item: Action) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SettingsTextField(label: "Action name", text: actionBinding(\.name))
            if let item = action {
                SettingsFieldRow {
                    HStack {
                        Text(item.sharedTarget == nil ? "EZ only" : "Shared with Saul").help(
                            "The Action is shared. Each app supplies its own text.")
                        CommandButton(native: .duplicate, "Duplicate action", caption: "Duplicate") {
                            copyAction(item, shared: false)
                        }
                        if item.sharedTarget == nil && model.configuration.sharedPresetRevision != nil
                            && item.capability == .write && !item.webSearch
                        {
                            Button("Copy to Shared") { copyAction(item, shared: true) }
                        }
                    }
                }
                if item.sharedTarget != nil {
                    SettingsFieldRow {
                        Toggle(
                            "Include permitted context in Saul",
                            isOn: Binding(
                                get: { action?.includeContext == true }, set: { action?.includeContext = $0 })
                        )
                    }
                }
            }
            if action?.sharedTarget == nil {
                SelectorPicker(
                    "Capability",
                    options: ActionCapability.allCases.filter { $0 != .speak }.map {
                        .init(value: $0, title: $0.name)
                    },
                    selection: actionBinding(\.capability))
            }
            let compatible = model.configuration.presets.filter { preset in
                preset.capability == action?.capability
                    && (action?.webSearch != true
                        || model.configuration.connections.first { $0.key == preset.connectionKey }?.kind
                            == .openAIAPI)
            }
            let presetOptions: [SelectorOption<UUID>] =
                (compatible.contains { $0.id == action?.presetID }
                    ? []
                    : [
                        .init(value: action!.presetID, title: "Unavailable preset", enabled: false)
                    ]) + compatible.map { .init(value: $0.id, title: $0.name) }
            SelectorPicker(
                "Default Model Preset",
                options: presetOptions,
                selection: Binding(
                    get: { action!.presetID },
                    set: {
                        action?.presetID = $0
                        if action?.sharedTarget == .agent { action?.sharedTarget = .model }
                    }))
            if action?.sharedTarget == .agent {
                AppNotice(message: "Agent execution is unavailable.", tone: .warning)
            }
            if action?.capability == .write && action?.sharedTarget == nil {
                SettingsFieldRow {
                    VStack(alignment: .leading, spacing: DesignTokens.spaceXs) {
                        Toggle("Search the web", isOn: actionBinding(\.webSearch))
                        if action?.webSearch == true {
                            Text("Requires an API Write preset. Each Run searches and adds search charges.")
                                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        }
                    }
                }
            }
            if action?.capability == .draw {
                SettingsFieldRow {
                    Toggle(
                        "Image input",
                        isOn: Binding(
                            get: { action?.imageInput != nil },
                            set: { action?.imageInput = $0 ? "Image" : nil }))
                }
                if action?.imageInput != nil {
                    SettingsTextField(
                        label: "Image input name",
                        text: Binding(
                            get: { action?.imageInput ?? "Image" }, set: { action?.imageInput = $0 }))
                }
            }
            if action?.capability == .write {
                SettingsTextEditor(label: "System prompt", text: actionBinding(\.systemPrompt), height: 125)
            }
            let parsed = Result { try item.validatedTemplate() }
            if action?.sharedTarget != nil {
                DisclosureGroup("Prompt template", isExpanded: $showTemplate) {
                    SettingsTextEditor(
                        label: "Use {{text}} only", text: actionBinding(\.template), height: 64)
                }
                .onChange(of: item.id, initial: true) { _, _ in
                    if case .failure = parsed { showTemplate = true } else { showTemplate = false }
                }
            } else {
                SettingsTextEditor(
                    label: action?.capability == .draw ? "Image prompt template" : "User input template",
                    text: actionBinding(\.template), height: action?.capability == .draw ? 125 : 64)
                if !model.minimumMode { SettingsFieldRow { templateHint } }
            }
            switch parsed {
            case .success(let template):
                DisclosureGroup(
                    model.minimumMode
                        ? "Preview"
                        : "Input preview · \(template.fields.count) field\(template.fields.count == 1 ? "" : "s")"
                ) {
                    VStack(spacing: 8) {
                        ForEach(template.fields, id: \.self) { field in
                            TextField(field, text: .constant("")).textFieldStyle(.roundedBorder).disabled(
                                true)
                        }
                    }.padding(.top, 8)
                }.font(AppStyle.caption)
            case .failure(let error):
                AppNotice(message: error.localizedDescription, tone: .warning)
            }
            SettingsEditButtons(
                item: "action", minimum: model.minimumMode, dirty: edits.actionIsDirty,
                saved: model.configuration.actions.contains { $0.id == action?.id },
                save: { edits.saveAction(model: model) }, remove: { edits.removeAction(model: model) })
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var templateHint: some View {
        Text("Use {{field name}} for each input. Repeated names share a field. All inputs are required.")
            .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
    }

    private func selectAction(_ item: Action) { edits.request(.action(item), model: model) }

    private func actionBinding<Value>(_ path: WritableKeyPath<Action, Value>) -> Binding<Value> {
        let original = action![keyPath: path]
        return Binding(get: { action?[keyPath: path] ?? original }, set: { action?[keyPath: path] = $0 })
    }
}
