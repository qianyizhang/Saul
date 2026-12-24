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
        VStack(alignment: .leading, spacing: 10) {
            if let message = edits.actionMessage {
                AppNotice(message: message, tone: edits.actionMessageTone)
            }
            if let item = action {
                SettingsEditButtons(
                    item: "action", locked: model.configurationLocked,
                    back: { edits.request(.actionsList, model: model) },
                    reload: { edits.request(.reload, model: model) }, dirty: edits.actionIsDirty,
                    saved: model.configuration.actions.contains { $0.id == action?.id },
                    save: { edits.saveAction(model: model) }, remove: { edits.removeAction(model: model) })

                actionEditor(item).disabled(model.configurationLocked)
            } else {
                HStack {
                    Button {
                        createAction(shared: model.configuration.sharedPresetRevision != nil)
                    } label: {
                        Text(
                            model.configuration.sharedPresetRevision != nil
                                ? "Add shared action" : "Add action")
                    }.disabled(
                        model.configurationLocked || model.configuration.presets.isEmpty
                            || (model.configuration.sharedPresetRevision != nil
                                && !model.configuration.presets.contains { $0.capability == .write })
                    )
                    if model.configuration.sharedPresetRevision != nil {
                        Button("Add EZ only") { createAction(shared: false) }
                            .buttonStyle(SettingsButtonStyle())
                            .disabled(model.configurationLocked || model.configuration.presets.isEmpty)
                    }

                    Spacer()
                }.buttonStyle(SettingsButtonStyle())
                if model.configuration.actions.isEmpty {
                    Text("No actions yet").foregroundStyle(AppStyle.secondaryText)
                }
                VStack(spacing: 0) {
                    ForEach(model.configuration.actions) { item in
                        let target = model.configuration.presets.first { $0.id == item.presetID }
                        let scope = item.sharedTarget == nil ? "EZ only" : "Shared"
                        SettingsItemRow(
                            name: item.name,
                            detail: (target?.name ?? "Missing preset")
                                + (item.webSearch ? " · Web search" : ""),
                            status: scope, warning: target == nil
                        ) { selectAction(item) }

                    }
                }.disabled(model.configurationLocked)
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
                        .init(value: item.presetID, title: "Unavailable preset", enabled: false)
                    ]) + compatible.map { .init(value: $0.id, title: $0.name) }
            SelectorPicker(
                "Default Model Preset",
                options: presetOptions,
                selection: Binding(
                    get: { action?.presetID ?? item.presetID },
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
            DisclosureGroup("Prompt template", isExpanded: $showTemplate) {
                SettingsTextEditor(
                    label: item.sharedTarget != nil
                        ? "Use {{text}} only"
                        : item.capability == .draw ? "Image prompt template" : "User input template",
                    text: actionBinding(\.template), height: item.capability == .draw ? 125 : 64)
                if item.sharedTarget == nil && !model.minimumMode { SettingsFieldRow { templateHint } }
            }
            .onChange(of: item.id, initial: true) { _, _ in
                showTemplate = item.template != "{{text}}"
                if case .failure = parsed { showTemplate = true }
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
