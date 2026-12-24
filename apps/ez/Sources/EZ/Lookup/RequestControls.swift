import EZCore
import SaulNativeValues
import SwiftUI

struct UndoNewLookupButton: View {
    @ObservedObject var lookup: LookupSession

    var body: some View {
        if lookup.canUndoNewQuery {
            CommandButton(.undo, "Undo New lookup", caption: "Undo") { lookup.undoNewQuery() }
        }
    }
}

struct LookupChoices: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession

    var body: some View {
        HStack(spacing: 8) {
            LookupChoiceButton(
                role: "Action", options: actions,
                selection: lookup.replayEntry?.actionSnapshot != nil
                    ? "saved" : lookup.selectedActionID?.uuidString ?? ""
            ) { value in
                if let id = UUID(uuidString: value) { lookup.chooseAction(id) }
            }
            .frame(minWidth: 0, maxWidth: .infinity)
            .disabled(lookup.busy)
            LookupChoiceButton(
                role: "Run with", options: presets, selection: presetSelection
            ) { lookup.chooseLookupPreset(UUID(uuidString: $0)) }
            .frame(minWidth: 0, maxWidth: .infinity)
            .disabled(lookup.busy || model.credentialBusy)
        }.frame(maxWidth: 368, alignment: .leading).frame(height: AppStyle.rowHeight)
    }

    private var actions: [LookupChoice] {
        var choices = model.configuration.actions.map {
            LookupChoice(
                id: $0.id.uuidString, name: $0.name + ($0.sharedTarget == nil ? "" : " · Shared"),
                symbol: $0.symbol, detail: $0.capability.name)
        }
        if let saved = lookup.replayEntry?.actionSnapshot {
            choices.insert(
                LookupChoice(
                    id: "saved", name: "Saved: \(saved.name)", symbol: saved.symbol,
                    detail: saved.capability.name),
                at: 0)
        }
        return choices
    }

    private var presetSelection: String {
        if lookup.replayEntry?.presetSnapshot != nil && lookup.overridePresetID == nil { return "saved" }
        return lookup.currentPreset?.id.uuidString ?? ""
    }

    private var presets: [LookupChoice] {
        var choices = model.configuration.presets.map { presetChoice($0) }
        if let saved = lookup.replayEntry?.presetSnapshot {
            choices.insert(presetChoice(saved, saved: true), at: 0)
        }
        return choices
    }

    private func presetChoice(_ preset: ModelPreset, saved: Bool = false) -> LookupChoice {
        let connection = model.configuration.connections.first { $0.key == preset.connectionKey }
        let speed =
            preset.capability == .write
            ? (preset.fast ? "Fast" : (model.minimumMode ? nil : "Standard")) : nil
        let detail = [
            preset.capability.name, connection?.lookupBillingLabel ?? "Connection unavailable",
            !saved && lookup.overridePresetID == preset.id && !model.minimumMode ? "Override" : nil,
        ].compactMap { $0 }.joined(separator: " · ")
        return LookupChoice(
            id: saved ? "saved" : preset.id.uuidString, name: saved ? "Saved: \(preset.name)" : preset.name,
            detail: detail, badge: speed, unavailable: lookup.lookupPresetChoiceIssue(preset))
    }
}

struct LookupBillingLabel: View {
    @ObservedObject var lookup: LookupSession

    var body: some View {
        if let connection = lookup.currentConnection {
            Text(connection.lookupBillingLabel(search: lookup.currentAction?.webSearch == true))
                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

extension ConnectionDefinition {
    fileprivate var lookupBillingLabel: String { lookupBillingLabel(search: false) }

    fileprivate func lookupBillingLabel(search: Bool) -> String {
        let provider = providerDisplayName
        let identity = name == provider ? provider : "\(provider) · \(name)"
        guard kind == .openAIAPI else { return identity }
        return identity + (search ? " · search charges apply" : " · billed separately")
    }
}

struct NextLookupDetailsButton: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    @State private var showDetails = false
    var body: some View {
        Button {
            showDetails.toggle()
        } label: {
            ControlLabel(symbol: .details, title: "Next lookup details").frame(width: 24, height: 24)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless).controlHint("Next lookup details")
        .popover(isPresented: $showDetails) {
            RequestDetails(model: model, lookup: model.lookup, showsAnswer: false) {
                showDetails = false
                model.settingsPresetID = lookup.currentPreset?.id
                model.openSettings(.models)
            }
        }
    }
}

struct RequestDetails: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    var showsAnswer = true
    var onConfigure: () -> Void
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if showsAnswer, let entry = lookup.selectedEntry {
                    Text("Answer details").font(AppStyle.heading)
                    LookupDetails(entry: entry)
                    DisclosureGroup("Inspect") {
                        InputOutputInspector(entry: entry).id(entry.id).padding(.top, 8)
                    }.font(AppStyle.caption)
                    Divider()
                    DisclosureGroup("Next lookup") { draftDetails.padding(.top, 8) }.font(AppStyle.caption)
                } else {
                    Text("Next lookup").font(AppStyle.heading)
                    draftDetails
                }
                Button("Models…", action: onConfigure)
            }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
        }.frame(width: 380).frame(maxHeight: 520).iconPresentation(model.minimumMode)
            .disclosureGroupStyle(FullRowDisclosureStyle())
    }

    private var draftDetails: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let preset = lookup.currentPreset {
                MetadataRow("Model Preset", value: preset.name)
                MetadataRow("Preset source", value: lookup.presetSource.label)
                MetadataRow("Model", value: preset.model)
                if let connection = lookup.currentConnection {
                    MetadataRow("Provider", value: connection.providerDisplayName)
                    MetadataRow("Connection", value: connection.name)
                } else {
                    MetadataRow("Connection", value: "Unavailable")
                }
                MetadataRow(
                    "Capability",
                    value: Presentation.formatOption(preset.capability.rawValue, as: .capability))
                if preset.capability == .draw {
                    MetadataRow(
                        "Output format",
                        value: Presentation.formatOption(lookup.outputFormat, as: .outputFormat))
                    MetadataRow(
                        "Size",
                        value: Presentation.formatOption(
                            (preset.imageOptions ?? ImageOptions()).size, as: .imageSize))
                    MetadataRow(
                        "Quality",
                        value: Presentation.formatOption(
                            (preset.imageOptions ?? ImageOptions()).quality, as: .imageQuality))
                } else {
                    MetadataRow(
                        "Effort", value: Presentation.formatOption(preset.effort, as: .effort))
                    MetadataRow("Requested speed", value: preset.fast ? "Fast" : "Standard")
                }
            } else {
                Text("No preset selected").font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            }
            if !model.minimumMode {
                Text("A preset override lasts until New lookup or an action change.")
                    .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            }
            if lookup.fast {
                Text("Fast requests priority service and may use more plan allowance.")
                    .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            }
        }.textSelection(.enabled)
    }
}

struct ActionInputs: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    var compact = false
    var presentation = 0
    var onConfigure: (() -> Void)? = nil
    var onEditSketch: (() -> Void)? = nil
    @FocusState private var focusedField: String?
    @State private var expandedField: String?
    var body: some View {
        let imageField = lookup.currentAction?.imageInput
        VStack(alignment: .leading, spacing: 8) {
            if imageField != nil && lookup.outputFormat != "png" {
                Button("Use PNG") { lookup.chooseOutputFormat("png") }
                    .help("EZ uses PNG for image edits")
            } else if lookup.currentAction?.capability == .draw && imageField == nil {
                SelectorPicker(
                    "Output format",
                    options: ImageOptions.formats.map {
                        .init(value: $0, title: $0 == "gif" ? "GIF · animated" : "PNG")
                    },
                    selection: Binding(get: { lookup.outputFormat }, set: { lookup.chooseOutputFormat($0) }),
                    compact: true)
            }
            if let label = imageField {
                if lookup.usesSketch && !compact {
                    SketchEditor(lookup: lookup, label: label, minimumMode: model.minimumMode).id(
                        lookup.draftRevision)
                } else {
                    ImageInputView(
                        model: model, lookup: model.lookup, label: label,
                        onEditSketch: lookup.usesSketch ? onEditSketch : nil)
                }
            } else if lookup.restoringSavedImage || lookup.canContinueWithoutSavedImage {
                ImageInputFeedback(lookup: lookup)
            }
            if lookup.inputFields.isEmpty {
                CommandButton(.actions, "Configure actions") {
                    if let onConfigure { onConfigure() } else { model.openSettings(.actions) }
                }
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(spacing: 8) {
                            ForEach(lookup.inputFields, id: \.self) { field in
                                let label = lookup.currentAction?.inputLabel(field) ?? field
                                let value = lookup.inputValues[field] ?? ""
                                let expanded = expandedField == field
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(label).font(AppStyle.control).foregroundStyle(
                                            AppStyle.secondaryText)
                                        Spacer(minLength: 4)
                                        if !value.isEmpty || expanded {
                                            Text(
                                                value.count == 1
                                                    ? "1 character" : "\(value.count.formatted()) characters"
                                            )
                                            .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                                            CommandButton(
                                                native: expanded ? .collapse : .expand,
                                                expanded ? "Collapse \(label)" : "Expand \(label)",
                                                caption: expanded ? "Collapse" : "Expand"
                                            ) {
                                                expandedField = expanded ? nil : field
                                                focusedField = field
                                            }.buttonStyle(.plain).foregroundStyle(AppStyle.accent).font(
                                                AppStyle.control)
                                        }
                                    }
                                    TextField(
                                        model.minimumMode
                                            ? ""
                                            : (field == "text"
                                                ? "Type or paste text, or use Look Up in EZ"
                                                : "Enter \(label)"),
                                        text: Binding(
                                            get: { lookup.inputValues[field] ?? "" },
                                            set: { lookup.setInput($0, for: field) }), axis: .vertical
                                    )
                                    .lineLimit(expanded ? 9 : (compact ? 2 : 4), reservesSpace: true)
                                    .notebookEditor(focused: focusedField == field).accessibilityLabel(label)
                                    .focused($focusedField, equals: field)
                                    .multilineDraftReturn()
                                }.id(field)
                            }
                        }
                    }
                    .onChange(of: focusedField) { _, field in
                        if let field { proxy.scrollTo(field) }
                    }
                }.frame(
                    height: expandedField != nil
                        ? 252
                        : compact
                            ? QuickLookupLayout.inputHeight(fieldCount: lookup.inputFields.count)
                            : min(248, CGFloat(lookup.inputFields.count) * 124)
                )
            }
        }
        .disabled(lookup.busy)
        .onAppear { focusInput() }
        .onChange(of: presentation) { _, _ in focusInput() }
        .onChange(of: lookup.draftRevision) { _, _ in
            expandedField = nil
            focusInput()
        }
        .onChange(of: lookup.inputFields) { _, _ in focusInput() }
        .onChange(of: lookup.busy) { _, busy in if !busy { focusInput() } }
    }

    private func focusInput() {
        Task { @MainActor in
            focusedField = nil
            // Action changes replace the fields; focus after the new controls exist.
            await Task.yield()
            guard !lookup.busy,
                compact == (NSApp.keyWindow is NSPanel)
            else { return }
            focusedField = lookup.inputFields.first
        }
    }
}

struct LookupComposerFooter<Details: View>: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    @ViewBuilder var details: () -> Details

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                LookupBillingLabel(lookup: lookup)
                controls
            }
            VStack(alignment: .trailing, spacing: 4) {
                LookupBillingLabel(lookup: lookup)
                controls
            }
        }
    }

    private var controls: some View {
        HStack(spacing: 8) {
            details()
            if lookup.busy {
                AttemptControls(model: model, lookup: lookup)
            } else {
                Button {
                    lookup.send()
                } label: {
                    ControlLabel(symbol: .run, iconOnly: false, showsIconWithTitle: true)
                }
                .controlHint("Run action", help: "Run · \(model.shortcuts.binding(for: .send).display)")
                .buttonStyle(.borderedProminent).disabled(!lookup.canSend)
            }
        }
    }
}
