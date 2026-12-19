import EZCore
import SaulNativeValues
import SwiftUI

struct ContentView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    private struct StopAndDelete {
        let row: HistoryRow
        let attemptID: UUID
    }
    @State private var pendingStop: StopAndDelete?
    @State private var page = AttemptReaderPage.answer
    @State private var showsRecentlyDeleted = false

    var body: some View {
        // Keep the system sidebar toolbar's own icon-only style outside the columns.
        NavigationSplitView {
            sidebar
                .labelStyle(EverydayLabelStyle(minimum: model.minimumMode))
                .navigationSplitViewColumnWidth(min: 210, ideal: 240, max: 300)
        } detail: {
            VStack(spacing: 0) {
                ThinkingDivider(activity: lookup.selectedResponseActivity)
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        if let entry = lookup.selectedEntry {
                            if lookup.usesSketch && lookup.showsMainComposer {
                                composer
                            } else {
                                answer(entry)
                            }
                        } else if lookup.selection != nil {
                            HistoryDetailNotice(model: model)
                        } else {
                            welcome
                            composer
                        }
                        if lookup.selectedEntry != nil {
                            HistoryDetailNotice(model: model)
                        }
                    }
                    .padding(30)
                    .frame(
                        maxWidth: (lookup.selectedEntry?.mode == .spelling && page == .answer)
                            || lookup.usesSketch ? 1140 : 684, alignment: .leading
                    )
                    .frame(maxWidth: .infinity)
                }
                if let warning = model.storageWarning {
                    AppNotice(message: warning, tone: .warning) { model.storageWarning = nil }
                        .padding(.horizontal, 20)
                }
                if let error = model.error, error != lookup.selectedEntry?.error {
                    AppNotice(message: error, tone: .danger) { model.error = nil }
                        .padding(.horizontal, 20)
                }
                if lookup.selectedEntry != nil && lookup.showsMainComposer && !lookup.usesSketch {
                    Divider()
                    composer.padding(20).frame(maxWidth: 664)
                } else if lookup.selectedEntry != nil && !lookup.showsMainComposer {
                    if lookup.busy {
                        HStack {
                            Spacer()
                            AttemptControls(model: model, lookup: model.lookup)
                        }.padding(.horizontal, 24).padding(.vertical, 12)
                    } else if lookup.hasRetainedDraft && !lookup.launcherPending {
                        Divider()
                        HStack {
                            if !model.minimumMode {
                                Text("Retained draft").foregroundStyle(AppStyle.secondaryText)
                            }
                            Spacer()
                            Button(model.minimumMode ? "Edit draft" : "Edit") {
                                lookup.showsMainComposer = true
                            }
                            .help("Edit retained draft").accessibilityLabel("Edit draft")
                        }.font(AppStyle.caption).padding(.horizontal, 24).padding(.vertical, 10)
                    }
                }
                if !model.minimumMode, let entry = lookup.selectedEntry {
                    LookupStatusLine(entry: entry)
                        .padding(.horizontal, 20).padding(.vertical, 7)
                }
            }
            .background(Color(nsColor: .textBackgroundColor))
            .labelStyle(EverydayLabelStyle(minimum: model.minimumMode))
        }
        .onChange(of: lookup.selectedEntry?.id) { _, _ in page = .answer }
        .tint(AppStyle.accent)
        .disclosureGroupStyle(FullRowDisclosureStyle())
        .alert(
            "Stop and delete?",
            isPresented: Binding(
                get: { pendingStop != nil },
                set: { if !$0 { pendingStop = nil } }
            ), presenting: pendingStop
        ) { intent in
            Button("Stop & delete", role: .destructive) {
                guard lookup.runningAttempt?.entry.id == intent.attemptID else { return }
                model.stopAndDeleteLookup(intent.row.recordID)
            }.disabled(
                lookup.runningAttempt?.entry.id != intent.attemptID
                    || !model.canStopAndDeleteLookup(intent.row.recordID))
            Button("Cancel", role: .cancel) {}
        } message: { intent in
            Text(
                "Stop the active request and move “\(intent.row.displayQuery)” to Recently deleted in EZ and Saul? You can restore it for 365 days."
            )
        }
        .sheet(isPresented: $model.showSettings) { SettingsView(model: model) }
        .sheet(isPresented: $showsRecentlyDeleted) {
            if let library = model.library {
                RecentlyDeletedView(model: model, library: library)
            }
        }
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("EZ").font(AppStyle.wordmark)
                .padding(.top, 20).padding(.horizontal, 18).padding(.bottom, 8)
            VStack(alignment: .leading, spacing: 0) {
                FullRowButton {
                    lookup.newQuery()
                } label: {
                    Label {
                        Text("New")
                    } icon: {
                        NativeSymbol.newDraft.image
                    }.labelStyle(.titleAndIcon)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .notebookRow(selected: lookup.selection == nil)
                }
                .accessibilityLabel("New lookup")
                .accessibilityAddTraits(lookup.selection == nil ? .isSelected : [])
                .disabled(lookup.busy || lookup.launcherPending)
                UndoNewLookupButton(lookup: lookup)
                    .buttonStyle(.borderless).padding(.horizontal, 8)
                HStack(spacing: 8) {
                    NativeSymbol.search.image.foregroundStyle(AppStyle.secondaryText).accessibilityHidden(
                        true)
                    TextField(
                        "Search history", text: $model.search,
                        prompt: Text("Search history").foregroundColor(AppStyle.secondaryText)
                    ).textFieldStyle(.plain)
                        .accessibilityLabel("Search history")
                }.padding(.horizontal, 8).frame(minHeight: AppStyle.rowHeight)
            }.font(AppStyle.control).padding(.horizontal, 10).padding(.bottom, 8)
            HStack {
                Text("History").font(AppStyle.control)
                Spacer()
                if !model.minimumMode {
                    Text("\(model.historyTotal)").font(AppStyle.caption.monospacedDigit())
                }
            }.foregroundStyle(AppStyle.secondaryText).padding(.horizontal, 18)
            List(selection: $lookup.selection) {
                ForEach(model.entries) { entry in
                    let status =
                        entry.status == "completed"
                        ? nil : (Presentation.saveState(entry.status) ?? Presentation.status(entry.status))
                    let showsMetadata = !model.minimumMode || status != nil
                    let rowSpacing: CGFloat = 5
                    VStack(alignment: .leading, spacing: rowSpacing) {
                        Text(entry.displayQuery.split(whereSeparator: \.isWhitespace).joined(separator: " "))
                            .font(AppStyle.control.weight(.regular)).foregroundStyle(DesignTokens.ink)
                            .lineLimit(2)
                        if showsMetadata {
                            HStack(spacing: 4) {
                                if !model.minimumMode {
                                    NativeSymbol.actionImage(named: entry.actionSymbol)
                                    Text(entry.actionName)
                                }
                                if let status {
                                    Text(status.label).foregroundStyle(status.tone.foreground)
                                }
                            }.font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        }
                    }
                    // Keep the row height by distributing the unused metadata gap above and below the title.
                    .padding(.vertical, showsMetadata ? rowSpacing : rowSpacing * 1.5)
                    .tag(entry.id)
                    .listRowBackground(lookup.selection == entry.id ? DesignTokens.subtle : nil)
                    .onAppear {
                        if entry.id == model.entries.last?.id { model.loadMoreHistory() }
                    }
                    .contextMenu {
                        deleteButton(entry)
                    }
                }
                if model.historyHasMore {
                    Button(model.historyLoading ? "Loading…" : "Load more") { model.loadMoreHistory() }
                        .disabled(model.historyLoading)
                }
            }.listStyle(.sidebar)
                .onDeleteCommand {
                    // Advancing the selection must not turn a held key into a bulk delete.
                    if let event = NSApp.currentEvent, event.type == .keyDown, event.isARepeat { return }
                    // The reader can retain an answer after search hides its row.
                    guard let selected = lookup.selection,
                        let row = model.entries.first(where: { $0.id == selected })
                    else { return }
                    requestDeletion(row)
                }
                .overlay {
                    if model.entries.isEmpty && model.historyLoading {
                        ProgressView("Loading history…")
                    } else if model.entries.isEmpty {
                        VStack(spacing: 8) {
                            Text(model.search.isEmpty ? "No history yet" : "No matching entries")
                                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                            if !model.search.isEmpty {
                                Button(model.minimumMode ? "Clear" : "Clear search") { model.search = "" }
                                    .help("Clear search").accessibilityLabel("Clear search").buttonStyle(
                                        .borderless)
                            }
                        }.frame(maxHeight: .infinity, alignment: .top).padding(.top, 16)
                    }
                }
            if model.library != nil {
                FullRowButton {
                    showsRecentlyDeleted = true
                } label: {
                    Label("Recently deleted", systemImage: ControlSymbol.trash.systemImage)
                        .labelStyle(.titleAndIcon)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .notebookRow(selected: false)
                }
                .padding(.horizontal, 10)
            }
            Spacer(minLength: 0)
            Divider()
            FullRowButton {
                model.openSettings(lookup.connectionGuidance(for: lookup.currentPreset)?.section ?? .overview)
            } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(
                            "Settings"
                        ).font(
                            AppStyle.control)
                        if model.connecting {
                            Text("Connecting…")
                                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        }
                    }
                    Spacer()
                    if !model.minimumMode { NativeSymbol.gear.image.foregroundStyle(.secondary) }
                }.padding(6)
            }.padding([.horizontal, .bottom], 12)
        }
        .foregroundStyle(DesignTokens.ink)
    }
    private var welcome: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("New lookup").font(AppStyle.subject)
            if lookup.currentAction == nil && !model.minimumMode {
                Text("Add an action to start your next run.").font(AppStyle.body).foregroundStyle(
                    AppStyle.secondaryText)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private func answer(_ entry: HistoryEntry) -> some View {
        AttemptReaderView(model: model, lookup: lookup, entry: entry, page: $page) {
            if entry.status != "pending" { answerActions(entry) }
            FollowUpComposer(lookup: lookup, entry: entry).id(entry.id)
        }
    }

    @ViewBuilder private func answerActions(_ entry: HistoryEntry) -> some View {
        let allowsDownload = entry.capability == .draw && model.imageData(for: entry) != nil
        let allowsCopy = entry.capability == .write && !entry.response.isEmpty
        let allowsReuse = lookup.canReuse(entry)
        let allowsDelete = model.canDeleteLookup(entry.recordID)
        if allowsDownload || allowsCopy || allowsReuse || entry.capability == .write || allowsDelete {
            HStack(spacing: 12) {
                if allowsDownload {
                    Button {
                        model.downloadImage(entry)
                    } label: {
                        ControlLabel(symbol: .download, title: "Download image")
                    }.help("Download image").accessibilityLabel("Download image")
                }
                if allowsCopy {
                    CopyButton(text: entry.citedResponse, title: "Copy answer")
                }
                Spacer(minLength: 4)
                if allowsReuse || entry.capability == .write || allowsDelete {
                    Menu {
                        if allowsReuse {
                            Button("Reuse request") { lookup.reuse(entry) }
                        }
                        if entry.capability == .write {
                            Button("Export Markdown…") { model.export(entry) }
                        }
                        if allowsDelete {
                            if allowsReuse || entry.capability == .write { Divider() }
                            deleteButton(HistoryRow(entry))
                        }
                    } label: {
                        ControlLabel(symbol: .more)
                    }
                    .menuStyle(.borderlessButton).fixedSize()
                    .help("Answer actions").accessibilityLabel("Answer actions")
                }
            }
            .buttonStyle(.borderless).tint(.primary).font(AppStyle.control)
        }
    }

    private func requestDeletion(_ entry: HistoryRow) {
        if model.canStopAndDeleteLookup(entry.recordID), let attempt = lookup.runningAttempt {
            pendingStop = StopAndDelete(row: entry, attemptID: attempt.entry.id)
        } else {
            model.deleteLookup(entry.recordID, expectedRevision: entry.revision)
        }
    }

    private func deleteButton(_ entry: HistoryRow) -> some View {
        Button(role: .destructive) {
            requestDeletion(entry)
        } label: {
            Text(model.canStopAndDeleteLookup(entry.recordID) ? "Stop & delete" : "Delete")
        }
        .help("Move to Recently deleted")
        .disabled(!model.canDeleteLookup(entry.recordID) && !model.canStopAndDeleteLookup(entry.recordID))
    }
    private var composer: some View {
        VStack(alignment: .leading, spacing: 12) {
            if lookup.selectedEntry != nil {
                HStack {
                    if !model.minimumMode {
                        Text("Draft").font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                    }
                    Spacer()
                    Button(model.minimumMode ? "Hide draft" : "Hide") { lookup.showsMainComposer = false }
                        .buttonStyle(.borderless).help("Hide draft").accessibilityLabel("Hide draft")
                }
            }
            LookupChoices(model: model, lookup: model.lookup)
            Divider()
            ActionInputs(model: model, lookup: model.lookup)
            if lookup.currentAction != nil {
                LookupComposerFooter(model: model, lookup: lookup) {
                    NextLookupDetailsButton(model: model, lookup: lookup)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
                let guidance = model.lookupGuidance
                if let message = guidance?.message ?? lookup.requestIssue {
                    Text(message).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let guidance, let section = guidance.section {
                    Button(guidance.editPreset ? "Edit preset" : AppModel.setupLabel(for: section)) {
                        if section == .configuration { model.settingsPresetID = lookup.currentPreset?.id }
                        model.openSettings(section)
                    }.disabled(guidance.editPreset && lookup.busy)
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
