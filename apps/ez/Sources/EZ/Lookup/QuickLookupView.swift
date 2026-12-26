import EZCore
import SaulNativeValues
import SwiftUI

private struct ReaderBounds: PreferenceKey {
    struct Bounds {
        var viewport: Anchor<CGRect>?
        var content: Anchor<CGRect>?
    }
    static var defaultValue: Bounds { Bounds() }
    static func reduce(value: inout Bounds, nextValue: () -> Bounds) {
        let next = nextValue()
        value.viewport = next.viewport ?? value.viewport
        value.content = next.content ?? value.content
    }
}

struct QuickLookupView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    @ObservedObject var controller: QuickLookupController
    @State private var showDetails = false
    private var showsInputs: Bool { lookup.lookupView != .read }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            controls.fixedSize(horizontal: false, vertical: true)
            if !showsInputs, let entry = lookup.selectedEntry {
                answerSection(entry)
            } else {
                HistoryDetailNotice(model: model).fixedSize(horizontal: false, vertical: true)
            }
            if !showsInputs, !model.minimumMode, let entry = lookup.selectedEntry {
                LookupStatusLine(entry: entry).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14).padding(.top, 10)
        .backgroundPreferenceValue(ReaderBounds.self) { bounds in
            GeometryReader { geometry in
                let layout = QuickLookupLayout(
                    height: geometry.size.height, readerHeight: bounds.viewport.map { geometry[$0].height },
                    showsInputs: showsInputs,
                    settledAnswer: !showsInputs && !lookup.busy ? lookup.selectedEntry?.id : nil,
                    contentHeight: bounds.content.map { geometry[$0].height })
                Color.clear.onChange(of: layout, initial: true) { _, layout in
                    controller.resizeContent(layout)
                }
            }
        }
        .frame(
            maxWidth: .infinity,
            maxHeight: .infinity, alignment: .topLeading
        )
        .background(Color(nsColor: .windowBackgroundColor)).tint(AppStyle.accent)
        .iconPresentation(model.minimumMode)
        .disclosureGroupStyle(FullRowDisclosureStyle())
        .ignoresSafeArea(.container, edges: .top)
        .onChange(of: lookup.selection) { _, _ in showDetails = false }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 10) {
            header
            if showsInputs {
                if lookup.lookupView == .editDraft {
                    Button("Back to answer") { lookup.backToAnswer() }.buttonStyle(.borderless)
                }
                LookupChoices(model: model, lookup: model.lookup)
                ActionInputs(
                    model: model, lookup: model.lookup, compact: true, presentation: controller.presentation,
                    onConfigure: { controller.showMain(settings: true) },
                    onEditSketch: {
                        controller.showMain()
                    })
                HStack {
                    Spacer()
                    LookupComposerFooter(model: model, lookup: lookup) { detailsButton }.controlSize(.small)
                }
            }
            if let runIssue {
                Text(runIssue).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !notices.isEmpty || setupSection != nil {
                ViewThatFits(in: .vertical) {
                    noticeContent.fixedSize(horizontal: false, vertical: true)
                    ScrollView { noticeContent }
                }
                .frame(maxHeight: QuickLookupLayout.maximumNoticeHeight)
            }
        }
    }

    private func answerSection(_ entry: HistoryEntry) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ThinkingDivider(activity: controller.isVisible ? lookup.selectedResponseActivity : nil)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    AttemptReaderView(
                        model: model, lookup: lookup, entry: entry, compact: true,
                        onReview: { controller.showMain() }
                    ) {
                        HStack(spacing: 12) {
                            if entry.capability == .draw, model.history.image.data(for: entry) != nil {
                                Button {
                                    model.downloadImage(entry)
                                } label: {
                                    ControlLabel(symbol: .download, title: "Download image")
                                }.buttonStyle(.borderless).controlHint("Download image")
                            } else if entry.capability == .write, !entry.response.isEmpty {
                                CopyButton(text: entry.citedResponse, title: "Copy answer")
                            }
                            detailsButton
                            Spacer()
                            EditDraftButton(lookup: lookup)
                        }.buttonStyle(.borderless)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    HistoryDetailNotice(model: model)
                }.anchorPreference(key: ReaderBounds.self, value: .bounds) { .init(content: $0) }
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
                .transformAnchorPreference(key: ReaderBounds.self, value: .bounds) { $0.viewport = $1 }
            FollowUpComposer(lookup: lookup, entry: entry)
                .fixedSize(horizontal: false, vertical: true).id(entry.id)
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            CommandButton(
                native: .newDraft, "New lookup", caption: "New",
                help: "New lookup · \(model.shortcuts.binding(for: .newLookup).display)"
            ) { controller.newQuery() }
            .disabled(!lookup.commandEnabled(.newLookup))
            UndoNewLookupButton(lookup: lookup)
            if !showsInputs && lookup.busy { AttemptControls(model: model, lookup: lookup) }
            Spacer(minLength: 0)
            Button {
                controller.showMain()
            } label: {
                ControlLabel(symbol: .openWorkspace)
            }.controlHint("Open EZ & history")
            Menu {
                if let entry = lookup.selectedEntry, lookup.canReuse(entry) {
                    Button("Reuse request") { lookup.reuse(entry) }
                    Divider()
                }
                Toggle("Min Mode", isOn: $model.minimumMode)
                Divider()
                Button("Settings…") { controller.showMain(settings: true) }
                Button("Connections…") { controller.showMain(settings: true, section: .connections) }
            } label: {
                ControlLabel(symbol: .more)
            }.menuStyle(.borderlessButton).fixedSize()
                .controlHint("Quick Lookup actions", help: "More")
            Button {
                controller.hide()
            } label: {
                ControlLabel(symbol: .close)
            }.controlHint("Hide Quick Lookup", help: "Hide · Esc")
        }.buttonStyle(.borderless).controlSize(.small)
    }

    private var detailsButton: some View {
        Button {
            showDetails.toggle()
        } label: {
            ControlLabel(symbol: .details, iconOnly: showsInputs).frame(minWidth: 24, minHeight: 24)
                .contentShape(Rectangle())
        }.buttonStyle(.borderless).controlHint(showsInputs ? "Next lookup details" : "Details")
            .popover(isPresented: $showDetails) {
                RequestDetails(model: model, lookup: lookup, showsAnswer: !showsInputs) {
                    showDetails = false
                    model.settingsPresetID = lookup.currentPreset?.id
                    controller.showMain(settings: true, section: .models)
                }
            }
    }

    private var noticeContent: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(notices, id: \.self) { message in
                AppNotice(
                    message: message,
                    tone: message == model.error || message == model.configurationError ? .danger : .warning)
            }
            if let section = setupSection {
                Button(AppModel.setupLabel(for: section)) {
                    if section == .models { model.settingsPresetID = lookup.currentPreset?.id }
                    controller.showMain(settings: true, section: section)
                }.controlSize(.small)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var notices: [String] {
        var messages: [String] = []
        for message in [
            controller.shortcutError, model.storageWarning,
            model.lookupGuidance?.message, model.configurationError, model.error,
        ].compactMap({ $0 }) {
            if !messages.contains(message), message != lookup.selectedEntry?.error {
                messages.append(message)
            }
        }
        return messages
    }
    private var setupSection: SettingsSection? { model.lookupGuidance?.section }
    private var runIssue: String? {
        guard showsInputs, !lookup.busy, model.lookupGuidance == nil
        else { return nil }
        return lookup.visibleRequestIssue
    }
}
