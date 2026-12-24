import EZCore
import SwiftUI

enum AttemptReaderPage: String, CaseIterable {
    case answer = "Answer"
    case details = "Details"
    case inspect = "Inspect"

    var symbol: ControlSymbol {
        switch self {
        case .answer: .answer
        case .details: .details
        case .inspect: .inspect
        }
    }
}

/// History uses tabs. Quick Lookup shares the answer and puts details in its popover.
struct AttemptReaderView<Actions: View>: View {
    @ObservedObject var model: AppModel
    @ObservedObject var lookup: LookupSession
    let entry: HistoryEntry
    var compact = false
    var page: Binding<AttemptReaderPage>?
    var onReview: () -> Void = {}
    @ViewBuilder var actions: () -> Actions

    var body: some View {
        let currentPage = page?.wrappedValue ?? .answer
        let comparison =
            currentPage == .answer && entry.capability != .draw && !entry.usesWebSearch
            ? SpellingComparison(entry: entry) : nil
        VStack(alignment: .leading, spacing: compact ? 10 : 20) {
            if let page {
                if comparison == nil, !entry.displayQuery.isEmpty {
                    ReaderQuery(text: entry.displayQuery)
                }
                HStack(spacing: 4) {
                    ForEach(AttemptReaderPage.allCases, id: \.self) { item in
                        let selected = page.wrappedValue == item
                        FullRowButton {
                            page.wrappedValue = item
                        } label: {
                            ControlLabel(symbol: item.symbol, iconOnly: model.minimumMode).frame(minWidth: 24)
                                .notebookRow(selected: selected)
                                .overlay(alignment: .bottom) {
                                    if selected {
                                        Rectangle().fill(DesignTokens.ink).frame(height: 2)
                                            .padding(.horizontal, 10).padding(.bottom, 3)
                                            .allowsHitTesting(false)
                                    }
                                }
                        }
                        .controlHint(item.rawValue)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }
                Divider()
            }
            switch currentPage {
            case .answer:
                LookupAnswerText(
                    entry: entry, activity: lookup.selectedResponseActivity, compact: compact,
                    showsQuery: page == nil, imageData: model.imageData(for: entry),
                    imageLoading: model.imageLoading, comparison: comparison)
            case .details:
                LookupDetails(entry: entry)
            case .inspect:
                InputOutputInspector(entry: entry).id(entry.id)
            }
            if let status = Presentation.saveState(entry.status) ?? Presentation.status(entry.status),
                entry.status != "pending",
                entry.status != "completed"
            {
                Text(status.label).font(AppStyle.caption).foregroundStyle(status.tone.foreground)
            }
            if let error = entry.error {
                AppNotice(message: error, tone: .danger)
            }
            if page?.wrappedValue != .details && page?.wrappedValue != .inspect {
                RetryAttemptNotice(lookup: lookup, entry: entry, onReview: onReview)
                if entry.parentID != nil {
                    Button {
                        lookup.openPreviousAnswer(for: entry)
                    } label: {
                        if lookup.previousAnswerLoading {
                            Text("Opening previous answer…")
                        } else {
                            ControlLabel(
                                symbol: .previous, title: "Previous answer", iconOnly: model.minimumMode)
                        }
                    }
                    .controlHint("Previous answer")
                    .buttonStyle(.borderless).disabled(lookup.previousAnswerLoading)
                    if let error = lookup.previousAnswerError {
                        AppNotice(message: error, tone: .warning)
                    }
                }
                if let source = entry.sourceURL, let url = URL(string: source),
                    ["http", "https"].contains(url.scheme?.lowercased() ?? "")
                {
                    Link(entry.sourceTitle?.isEmpty == false ? entry.sourceTitle! : source, destination: url)
                        .font(AppStyle.caption)
                }
                actions()
            }
        }
    }
}

private struct ReaderQuery: View {
    let text: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            if !text.contains(where: \.isNewline) {
                Text(verbatim: text).font(AppStyle.subject).fixedSize()
            }
            Text(verbatim: text).font(AppStyle.body).lineSpacing(4)
                .fixedSize(horizontal: false, vertical: true)
        }
        .textSelection(.enabled)
    }
}

struct HistoryDetailNotice: View {
    @ObservedObject var model: AppModel

    var body: some View {
        if model.historyDetailLoading {
            ProgressView(
                model.lookup.selectedEntry == nil ? "Loading saved lookup…" : "Refreshing saved lookup…")
        } else if let error = model.historyDetailError {
            AppNotice(message: error, tone: .danger)
            CommandButton(.retry) { model.reloadHistorySelection() }
        }
    }
}
