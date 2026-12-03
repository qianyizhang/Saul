import EZCore
import SaulNativeValues
import SwiftUI

struct ActionsSettingsView: View {
    @ObservedObject var model: AppModel
    @Binding var edits: ConfigurationEditor
    private var action: Action? {
        get { edits.action }
        nonmutating set { edits.action = newValue }
    }

    @State private var confirmsRemoval = false

    var body: some View {
        SettingsCard {
            VStack(alignment: .leading, spacing: 14) {
                SettingsPageHeader(title: "Actions") {
                    SettingsReloadButton { edits.request(.reload, model: model) }
                    Button {
                        guard let defaultPreset = model.configuration.presets.first else { return }
                        selectAction(
                            Action(name: "New action", presetID: defaultPreset.id, template: "{{text}}"))
                    } label: {
                        ControlLabel(
                            symbol: .add, title: "Add action", iconOnly: false, showsIconWithTitle: true)
                    }.help("Add action").accessibilityLabel("Add action").disabled(
                        model.configurationLocked || model.configuration.presets.isEmpty)
                }
                HStack(alignment: .top, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(model.configuration.actions) { item in
                            FullRowButton {
                                selectAction(item)
                            } label: {
                                Label {
                                    Text(item.name)
                                } icon: {
                                    NativeSymbol.actionImage(named: item.symbol)
                                }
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
                    if action != nil {
                        actionEditor
                    } else if !model.minimumMode {
                        Text("Add an action with a prompt and a default preset.").foregroundStyle(.secondary)
                    }
                }.disabled(model.configurationLocked)
                if let message = edits.actionMessage {
                    AppNotice(message: message, tone: edits.actionMessageTone)
                }
            }
        }
        .alert("Remove action?", isPresented: $confirmsRemoval) {
            Button("Remove", role: .destructive) { edits.removeAction(model: model) }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove this action from saved settings? Earlier answers keep their original request.")
        }
    }

    private var actionEditor: some View {
        VStack(alignment: .leading, spacing: 10) {
            SettingsFieldRow("Action name") {
                TextField("Action name", text: actionBinding(\.name)).textFieldStyle(.roundedBorder)
            }
            SelectorPicker(
                "Capability",
                options: ActionCapability.allCases.filter { $0 != .speak }.map {
                    .init(value: $0, title: $0.name)
                },
                selection: actionBinding(\.capability))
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
                        .init(value: action!.presetID, title: "Unavailable preset")
                    ]) + compatible.map { .init(value: $0.id, title: $0.name) }
            SelectorPicker(
                "Default preset",
                options: presetOptions,
                selection: actionBinding(\.presetID))
            if action?.capability == .write {
                Toggle("Search the web", isOn: actionBinding(\.webSearch))
                if action?.webSearch == true {
                    Text("Requires an API Write preset. Each Run searches and adds search charges.")
                        .font(AppStyle.caption).foregroundStyle(.secondary)
                }
            }
            if action?.capability == .draw {
                Toggle(
                    "Image input",
                    isOn: Binding(
                        get: { action?.imageInput != nil },
                        set: { action?.imageInput = $0 ? "Image" : nil }))
                if action?.imageInput != nil {
                    TextField(
                        "Image input name",
                        text: Binding(
                            get: { action?.imageInput ?? "Image" }, set: { action?.imageInput = $0 })
                    )
                    .textFieldStyle(.roundedBorder).accessibilityLabel("Image input name")
                }
            }
            if action?.capability == .write {
                SettingsTextEditor(label: "System prompt", text: actionBinding(\.systemPrompt), height: 125)
            }
            SettingsTextEditor(
                label: action?.capability == .draw ? "Image prompt template" : "User input template",
                text: actionBinding(\.template), height: action?.capability == .draw ? 125 : 64)
            if !model.minimumMode { templateHint }
            if let template = try? PromptTemplate(action?.template ?? "") {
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
            } else {
                AppNotice(message: templateError, tone: .warning)
            }
            HStack {
                Button(model.minimumMode ? "Save" : "Save action") { edits.saveAction(model: model) }.help(
                    "Save action"
                )
                .accessibilityLabel("Save action").buttonStyle(.borderedProminent).disabled(
                    !edits.actionIsDirty)
                Spacer()
                if model.configuration.actions.contains(where: { $0.id == action?.id }) {
                    Button(model.minimumMode ? "Remove" : "Remove action", role: .destructive) {
                        confirmsRemoval = true
                    }.help("Remove action").accessibilityLabel("Remove action")
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var templateHint: some View {
        Text("Use {{field name}} for each input. Repeated names share a field. All inputs are required.")
            .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
    }

    private func selectAction(_ item: Action) { edits.request(.action(item), model: model) }

    private var templateError: String {
        do {
            _ = try PromptTemplate(action?.template ?? "")
            return ""
        } catch { return error.localizedDescription }
    }
    private func actionBinding<Value>(_ path: WritableKeyPath<Action, Value>) -> Binding<Value> {
        let original = action![keyPath: path]
        return Binding(get: { action?[keyPath: path] ?? original }, set: { action?[keyPath: path] = $0 })
    }
}
