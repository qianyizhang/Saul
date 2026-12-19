import EZCore
import SaulNativeValues
import SwiftUI

private struct ReaderBounds: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil

    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = nextValue() ?? value
    }
}

struct QuickLookupView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    @ObservedObject var controller: QuickLookupController
    @State private var showDetails = false
    @State private var showsComposer = false
    private var showsInputs: Bool { !model.minimumMode || lookup.selectedEntry == nil || showsComposer }
    private var showsSeparateDraft: Bool {
        showsInputs && (lookup.selectedEntry.map { lookup.hasSeparateDraft(for: $0) } ?? false)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            controls.fixedSize(horizontal: false, vertical: true)
            if let entry = lookup.selectedEntry {
                answerSection(entry)
            } else {
                HistoryDetailNotice(model: model).fixedSize(horizontal: false, vertical: true)
            }
            if !model.minimumMode, let entry = lookup.selectedEntry {
                LookupStatusLine(entry: entry).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14).padding(.top, 10)
        // Resolve both sizes from the same layout pass. Subtract the flexible scroll
        // viewport so resizing the panel cannot feed back into its own minimum.
        .backgroundPreferenceValue(ReaderBounds.self) { bounds in
            GeometryReader { geometry in
                let viewport = bounds.map { geometry[$0].height } ?? 0
                let layout = QuickLookupLayout(
                    controlsHeight: ceil(geometry.size.height - viewport),
                    showsAnswer: bounds != nil, showsInputs: showsInputs)
                Color.clear.onChange(of: layout, initial: true) { _, layout in
                    controller.resizeContent(layout)
                }
            }
        }
        .frame(
            minWidth: QuickLookupLayout.minimumWidth, maxWidth: .infinity,
            maxHeight: .infinity, alignment: .topLeading
        )
        .background(Color(nsColor: .windowBackgroundColor)).tint(AppStyle.accent)
        .labelStyle(EverydayLabelStyle(minimum: model.minimumMode))
        .disclosureGroupStyle(FullRowDisclosureStyle())
        .ignoresSafeArea(.container, edges: .top)
        .onChange(of: lookup.selection) { _, _ in showsComposer = false }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 10) {
            header
            if showsInputs {
                if showsSeparateDraft { sectionHeading("Draft") }
                LookupChoices(model: model, lookup: model.lookup)
                ActionInputs(
                    model: model, lookup: model.lookup, compact: true, presentation: controller.presentation,
                    onConfigure: { controller.showMain(settings: true) },
                    onEditSketch: {
                        lookup.showsMainComposer = true
                        controller.showMain()
                    })
            }
            actions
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

    private func sectionHeading(_ title: String) -> some View {
        Text(title).font(AppStyle.heading).accessibilityAddTraits(.isHeader)
    }

    private func answerSection(_ entry: HistoryEntry) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ThinkingDivider(activity: controller.isVisible ? lookup.selectedResponseActivity : nil)
            if showsSeparateDraft {
                sectionHeading("Earlier answer")
            }
            ScrollView {
                AttemptReaderView(
                    model: model, lookup: lookup, entry: entry, compact: true,
                    onReview: { controller.showMain() }
                ) {
                    if entry.capability == .draw, model.imageData(for: entry) != nil {
                        Button {
                            model.downloadImage(entry)
                        } label: {
                            ControlLabel(symbol: .download, title: "Download image")
                        }.buttonStyle(.borderless).help("Download image").accessibilityLabel("Download image")
                    } else if entry.capability == .write, !entry.response.isEmpty {
                        CopyButton(text: entry.citedResponse, title: "Copy answer")
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HistoryDetailNotice(model: model)
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
                .anchorPreference(key: ReaderBounds.self, value: .bounds) { $0 }
            FollowUpComposer(lookup: lookup, entry: entry)
                .fixedSize(horizontal: false, vertical: true).id(entry.id)
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Button("New") { controller.newQuery() }
                .help("New lookup · \(model.shortcuts.binding(for: .newLookup).display)")
                .accessibilityLabel("New lookup")
                .disabled(!lookup.commandEnabled(.newLookup))
            UndoNewLookupButton(lookup: lookup)
            Spacer(minLength: 0)
            Button {
                controller.showMain()
            } label: {
                ControlLabel(symbol: .openWorkspace)
            }.help("Open EZ & history").accessibilityLabel("Open EZ & history")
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
                .help("More")
                .accessibilityLabel("Quick Lookup actions")
            Button {
                controller.hide()
            } label: {
                ControlLabel(symbol: .close)
            }.help("Hide · Esc").accessibilityLabel("Hide Quick Lookup")
        }.buttonStyle(.borderless).controlSize(.small)
    }

    private var actions: some View {
        HStack {
            if model.minimumMode && lookup.selectedEntry != nil && !lookup.busy && !lookup.launcherPending
                && (showsComposer || lookup.hasRetainedDraft)
            {
                Button(showsInputs ? "Hide draft" : "Edit draft") { showsComposer.toggle() }
                    .buttonStyle(.borderless)
            }
            Spacer()
            LookupComposerFooter(model: model, lookup: lookup, showsRun: showsInputs) {
                Button {
                    showDetails.toggle()
                } label: {
                    ControlLabel(symbol: .details).frame(width: 24, height: 24)
                        .contentShape(Rectangle())
                }.buttonStyle(.borderless).help("Details")
                    .accessibilityLabel("Details")
                    .popover(isPresented: $showDetails) {
                        RequestDetails(model: model, lookup: lookup) {
                            showDetails = false
                            model.settingsPresetID = lookup.currentPreset?.id
                            controller.showMain(settings: true, section: .configuration)
                        }
                    }
            }
        }.controlSize(.small)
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
                    if section == .configuration { model.settingsPresetID = lookup.currentPreset?.id }
                    controller.showMain(settings: true, section: section)
                }.controlSize(.small)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var notices: [String] {
        var messages: [String] = []
        for message in [
            controller.shortcutError, controller.launcherError, model.storageWarning,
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
        guard showsInputs, !lookup.busy, !lookup.launcherPending, model.lookupGuidance == nil
        else { return nil }
        return lookup.requestIssue
    }
}
