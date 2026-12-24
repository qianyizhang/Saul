import EZCore
import SwiftUI

struct LibraryMove {
    let snapshot: String
    let write = HistoryWrite(expectedRevision: nil)
}

@MainActor struct LibraryMaintenance {
    let reader: HistoryReader
    let writer: HistoryWriter

    func list(after cursor: HistoryCursor?) async throws -> HistoryPage {
        if cursor == nil { try await writer.pruneExpired() }
        return try await reader.list(.library, visibility: .masked, after: cursor)
    }

    func restore(_ row: HistoryRow) async throws {
        guard let revision = row.revision else { throw EZError("Reload Recently deleted.") }
        _ = try await writer.restore(.record(row.recordID), write: HistoryWrite(expectedRevision: revision))
    }

    func purge(_ row: HistoryRow) async throws {
        guard let revision = row.revision else { throw EZError("Reload Recently deleted.") }
        _ = try await writer.purge(.record(row.recordID), write: HistoryWrite(expectedRevision: revision))
    }

    func prepareMove() async throws -> LibraryMove {
        try await LibraryMove(snapshot: writer.libraryMaskSnapshot())
    }

    func move(_ move: LibraryMove) async throws {
        _ = try await writer.maskLibrary(expectedSnapshot: move.snapshot, write: move.write)
    }
}

struct RecentlyDeletedView: View {
    @ObservedObject var model: AppModel
    let library: LibraryMaintenance
    @Environment(\.dismiss) private var dismiss
    @State private var page: [HistoryRow] = []
    @State private var next: HistoryCursor?
    @State private var selected: UUID?
    @State private var confirmation: Confirmation?
    @State private var failure: String?
    @State private var loading = false
    @State private var retry: LibraryMove?
    @State private var status: String?

    private var selectedRow: HistoryRow? { page.first { $0.id == selected } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Recently deleted").font(AppStyle.subject)
            List(selection: $selected) {
                ForEach(page) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.displayQuery).font(AppStyle.control).lineLimit(2).help(row.displayQuery)
                        if let date = row.maskedAt {
                            Text("Deleted \(date.formatted(date: .abbreviated, time: .omitted))")
                                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        }
                    }.tag(row.id)
                }
                if let next {
                    Button("Load more") { Task { await reload(after: next) } }.disabled(loading)
                }
            }
            .overlay {
                if loading && page.isEmpty {
                    ProgressView("Loading Recently deleted…")
                } else if page.isEmpty && failure == nil {
                    Text("No recently deleted history").foregroundStyle(.secondary)
                }
            }
            if let failure {
                VStack(alignment: .leading) {
                    AppNotice(message: failure, tone: .danger)
                    HStack {
                        CommandButton(.refresh) { Task { await reload() } }
                        if let retry {
                            Button("Retry move") { Task { await change(.move(retry)) } }
                                .disabled(!model.canMaintainLibrary)
                        }
                    }.disabled(loading)
                }.font(AppStyle.caption)
            }
            if let status {
                AppNotice(message: status, tone: .info)
            }
            Button("Move all…", role: .destructive) {
                Task { await prepareMove() }
            }
            .help("Move all history to Recently deleted")
            .accessibilityLabel("Move all history to Recently deleted")
            .disabled(!model.canMaintainLibrary || loading || retry != nil)
            HStack {
                Spacer()
                if let row = selectedRow {
                    Button("Delete permanently…", role: .destructive) { confirmation = .purge(row) }
                    CommandButton(native: .restore, "Restore") { Task { await change(.restore(row)) } }
                }
                CommandButton(.close, "Done") { dismiss() }.keyboardShortcut(.cancelAction)
            }.disabled(loading)
        }
        .iconPresentation(model.minimumMode)
        .padding(20)
        .frame(minWidth: 500, idealWidth: 620, minHeight: 360)
        .interactiveDismissDisabled(loading)
        .task { await reload() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) {
            _ in
            guard confirmation == nil else { return }
            Task { await reload() }
        }
        .alert(
            confirmation?.title ?? "",
            isPresented: Binding(
                get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }),
            presenting: confirmation
        ) { decision in
            Button(decision.action, role: .destructive) {
                confirmation = nil
                Task { await change(decision.mutation) }
            }
            Button("Cancel", role: .cancel) { confirmation = nil }
        } message: { decision in
            Text(decision.message)
        }
    }

    private enum Confirmation {
        case purge(HistoryRow)
        case move(LibraryMove)

        var title: String {
            switch self {
            case .purge: "Delete permanently?"
            case .move: "Move all history to Recently deleted?"
            }
        }

        var action: String {
            switch self {
            case .purge: "Delete permanently"
            case .move: "Move all"
            }
        }

        var message: String {
            switch self {
            case .purge(let row): "Permanently delete “\(row.displayQuery)” from EZ and Saul?"
            case .move:
                "Move all visible Library records in Saul and EZ on this Mac. You can restore the moved records for 365 days."
            }
        }

        var mutation: Mutation {
            switch self {
            case .purge(let row): .purge(row)
            case .move(let move): .move(move)
            }
        }
    }

    private func reload(after cursor: HistoryCursor? = nil) async {
        guard !loading, confirmation == nil else { return }
        loading = true
        defer { loading = false }
        do {
            let result = try await library.list(after: cursor)
            page = cursor == nil ? result.rows : page + result.rows
            next = result.next
            if retry == nil { failure = nil }
        } catch {
            if !Task.isCancelled { failure = error.localizedDescription }
        }
    }

    private func prepareMove() async {
        guard !loading, model.canMaintainLibrary else { return }
        loading = true
        status = nil
        failure = nil
        defer { loading = false }
        do {
            confirmation = try await .move(library.prepareMove())
        } catch {
            failure = error.localizedDescription
        }
    }

    private enum Mutation {
        case restore(HistoryRow)
        case purge(HistoryRow)
        case move(LibraryMove)
    }

    private func change(_ action: Mutation) async {
        guard !loading else { return }
        loading = true
        status = nil
        do {
            switch action {
            case .restore(let row): try await library.restore(row)
            case .purge(let row): try await library.purge(row)
            case .move(let move):
                guard model.canMaintainLibrary else {
                    throw EZError("Stop the running request in EZ before moving History.")
                }
                try await library.move(move)
                retry = nil
                status = "Library history moved to Recently deleted."
            }
            selected = nil
            model.refreshHistory()
            loading = false
            await reload()
        } catch {
            let message = error.localizedDescription
            if case .move(let move) = action {
                retry =
                    error is LibraryMaskConflict || message.contains("Stop the running request in ")
                    ? nil : move
            }
            failure = message
            loading = false
        }
    }
}
