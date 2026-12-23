import EZCore
import SaulNativeValues
import SwiftUI

struct PresetsSettingsView: View {
    @ObservedObject var model: AppModel
    @Binding var edits: ConfigurationEditor
    private var preset: ModelPreset? {
        get { edits.preset }
        nonmutating set { edits.preset = newValue }
    }

    private func selectPreset(_ item: ModelPreset) { edits.request(.preset(item), model: model) }

    private var catalogModels: [ConnectionModel] {
        model.connectionCatalog(preset?.connectionKey ?? "")?.models ?? []
    }

    var body: some View {
        SettingsCard {
            VStack(alignment: .leading, spacing: 14) {
                SettingsPageHeader(title: "Model Presets") {
                    Button {
                        var draft = ModelPreset(name: "New preset", model: "", effort: "", fast: false)
                        let options = model.modelsForPreset(draft)
                        let current = model.lookup.currentPreset.flatMap {
                            $0.connectionKey == draft.connectionKey ? $0.model : nil
                        }
                        let option = options.first { $0.id == current } ?? options.first
                        if let option {
                            draft.model = option.id
                            draft.effort = option.quickEffort
                        }
                        selectPreset(draft)
                    } label: {
                        ControlLabel(symbol: .add, title: "Add preset")
                    }.help("Add preset").accessibilityLabel("Add preset").disabled(model.configurationLocked)
                    Spacer(minLength: 8)
                    SettingsReloadButton { edits.request(.reload, model: model) }
                }.buttonStyle(SettingsButtonStyle(iconOnly: true))
                HStack(alignment: .top, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(model.configuration.presets) { item in
                            FullRowButton {
                                selectPreset(item)
                            } label: {
                                Text(item.name).frame(maxWidth: .infinity, alignment: .leading)
                                    .notebookRow(selected: preset?.id == item.id)
                            }
                            .accessibilityAddTraits(preset?.id == item.id ? .isSelected : [])
                        }
                        if model.configuration.presets.isEmpty {
                            Text("No presets yet").foregroundStyle(.secondary)
                        }
                    }.frame(width: 145)
                    Divider()
                    if preset != nil {
                        presetEditor
                    } else if !model.minimumMode {
                        Text("Add a preset to choose a model, effort, and speed.").foregroundStyle(.secondary)
                    }
                }.disabled(model.configurationLocked)
                if let message = edits.presetMessage {
                    AppNotice(message: message, tone: edits.presetMessageTone)
                }
            }
        }
    }

    private var presetEditor: some View {
        VStack(alignment: .leading, spacing: 10) {
            SettingsTextField(label: "Preset name", text: presetBinding(\.name))
            let modelSelection = Binding(
                get: { preset?.model ?? "" },
                set: { value in
                    preset?.model = value
                    if let option = catalogModels.first(where: { $0.id == value }) {
                        preset?.effort =
                            option.efforts.first(where: { ["none", "minimal", "low"].contains($0) })
                            ?? option.defaultEffort
                        preset?.fast = false
                    }
                })
            SelectorPicker(
                "Connection",
                options: (model.configuration.connections.contains { $0.key == preset?.connectionKey }
                    ? []
                    : [
                        .init(
                            value: preset?.connectionKey ?? "",
                            title: "\(preset?.connectionKey ?? "Unknown") (unavailable)", enabled: false)
                    ])
                    + model.configuration.connections.map { .init(value: $0.key, title: $0.name) },
                selection: presetBinding(\.connectionKey))
            let supported =
                model.configuration.connections.first { $0.key == preset?.connectionKey }?.capabilities ?? []
            SelectorPicker(
                "Capability",
                options: ActionCapability.allCases.map {
                    .init(
                        value: $0, title: supported.contains($0) ? $0.name : "\($0.name) (unavailable)",
                        enabled: supported.contains($0))
                }, selection: presetCapabilityBinding)
            let available = catalogModels.filter {
                $0.capabilities.isEmpty || $0.capabilities.contains(preset?.capability ?? .write)
            }
            SelectorPicker(
                "Model",
                options: (available.contains { $0.id == preset?.model }
                    ? []
                    : [
                        .init(
                            value: preset?.model ?? "",
                            title:
                                "\(preset?.model.isEmpty == false ? preset!.model : "Choose a model") (unavailable)",
                            enabled: false
                        )
                    ])
                    + available.map {
                        .init(
                            value: $0.id,
                            title: $0.name + ($0.capabilities.isEmpty ? " · capability unverified" : ""))
                    },
                selection: modelSelection)
            if preset?.capability == .draw {
                DisclosureGroup("Image settings") {
                    VStack(alignment: .leading, spacing: 12) {
                        SelectorPicker(
                            "Output format",
                            options: ImageOptions.formats.map {
                                .init(value: $0, title: Presentation.formatOption($0, as: .outputFormat))
                            }, selection: imageOptionBinding(\.outputFormat))
                        SelectorPicker(
                            "Size",
                            options: ImageOptions.sizes.map {
                                .init(value: $0, title: Presentation.formatOption($0, as: .imageSize))
                            }, selection: imageOptionBinding(\.size))
                        SelectorPicker(
                            "Quality",
                            options: ImageOptions.qualities.map {
                                .init(value: $0, title: Presentation.formatOption($0, as: .imageQuality))
                            }, selection: imageOptionBinding(\.quality))
                    }.padding(.top, 8)
                }
            } else if preset?.capability == .speak {
                SelectorPicker(
                    "Voice",
                    options: SpeechOptions.voices.map {
                        .init(value: $0, title: Presentation.formatOption($0, as: .voice))
                    }, selection: speechVoiceBinding)
                if let preset { SpeakPreview(model: model, preset: preset, saved: !edits.presetIsDirty) }
            } else {
                DisclosureGroup("Options") {
                    let selected = catalogModels.first { $0.id == preset?.model }
                    let efforts = selected?.efforts ?? []
                    SelectorPicker(
                        "Effort",
                        options: [.init(value: "", title: "Default")]
                            + ((!efforts.contains(preset?.effort ?? "") && preset?.effort.isEmpty == false)
                                ? [
                                    .init(
                                        value: preset!.effort, title: "\(preset!.effort) (unavailable)",
                                        enabled: false)
                                ]
                                : [])
                            + efforts.map {
                                .init(value: $0, title: Presentation.formatOption($0, as: .effort))
                            },
                        selection: presetBinding(\.effort))
                    let officialAPI =
                        model.configuration.connections.first { $0.key == preset?.connectionKey }.map {
                            $0.kind == .openAIAPI && $0.endpoint == "https://api.openai.com/v1"
                        } ?? false
                    let supportsFast = selected?.fastTier != nil || officialAPI
                    SelectorPicker(
                        "Speed",
                        options: [
                            .init(value: false, title: "Standard"),
                            .init(
                                value: true, title: supportsFast ? "Fast" : "Fast (unavailable)",
                                enabled: supportsFast),
                        ], selection: presetBinding(\.fast))
                }
            }
            if let preset,
                let issue = model.lookup.connectionIssue(for: preset)
                    ?? model.connectionError(preset.connectionKey) ?? model.presetIssue(preset)
            {
                AppNotice(message: issue, tone: .warning)
            }
            SettingsEditButtons(
                item: "preset", minimum: model.minimumMode, dirty: edits.presetIsDirty,
                saved: model.configuration.presets.contains { $0.id == preset?.id },
                save: { edits.savePreset(model: model) }, remove: { edits.removePreset(model: model) })
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func presetBinding<Value>(_ path: WritableKeyPath<ModelPreset, Value>) -> Binding<Value> {
        let original = preset![keyPath: path]
        return Binding(get: { preset?[keyPath: path] ?? original }, set: { preset?[keyPath: path] = $0 })
    }
    private var speechVoiceBinding: Binding<String> {
        Binding(
            get: { (preset?.speechOptions ?? SpeechOptions()).voice },
            set: { preset?.speechOptions = SpeechOptions(voice: $0) })
    }
    private var presetCapabilityBinding: Binding<ActionCapability> {
        Binding(
            get: { preset?.capability ?? .write },
            set: { capability in
                if capability == .speak && preset?.capability != .speak {
                    preset?.model = catalogModels.first(where: { $0.capabilities.contains(.speak) })?.id ?? ""
                    preset?.effort = ""
                    preset?.fast = false
                    preset?.speechOptions = preset?.speechOptions ?? SpeechOptions()
                }
                preset?.capability = capability
            })
    }
    private func imageOptionBinding(_ path: WritableKeyPath<ImageOptions, String>) -> Binding<String> {
        Binding(
            get: { (preset?.imageOptions ?? ImageOptions())[keyPath: path] },
            set: { value in
                var options = preset?.imageOptions ?? ImageOptions()
                options[keyPath: path] = value
                preset?.imageOptions = options
            })
    }
}
