import EZAgent
import EZCore
import Foundation

extension HistoryStore.RecordID {
    fileprivate init(wire: String) throws {
        if wire.hasPrefix("ez:") {
            guard let id = UUID(uuidString: String(wire.dropFirst(3))) else { throw AgentError.invalid }
            self = .native(id)
        } else {
            self = .browser(selectionID: wire)
        }
    }
    fileprivate var wire: String {
        switch self {
        case .native(let uuid): "ez:" + uuid.wireID
        case .browser(let id): id
        }
    }
    fileprivate var source: String {
        switch self {
        case .native: "ez"
        case .browser: "saul"
        }
    }
}
extension HistoryRow {
    fileprivate var summary: Object {
        [
            "id": recordID.wire, "source": recordID.source, "title": actionName,
            "excerpt": String(displayQuery.prefix(320)), "bookmarked": bookmarked, "deleted": maskedAt != nil,
            "revision": revision ?? 0, "createdAt": Int64(createdAt.timeIntervalSince1970 * 1000),
        ]
    }
}
extension AgentAccess {
    private func list(_ reader: HistoryReader, _ args: Object, _ pair: AgentPair) async throws -> Object {
        let query = args["query"] as? String ?? ""
        let view: HistoryVisibility = args["deleted"] as? Bool == true ? .masked : .visible
        let limit = args["limit"] as? Int ?? 20
        let id = try (args["id"] as? String).map { try HistoryStore.RecordID(wire: $0) }
        let scope = try revision([pair.revision.wireID, args.filter { $0.key != "cursor" }] as [Any])
        var cursor: HistoryCursor?
        if let text = args["cursor"] as? String {
            guard let data = Data(base64Encoded: text), let token = try? object(data),
                token["scope"] as? String == scope, let time = token["time"] as? Int64
            else { throw AgentError.invalid }
            cursor = HistoryCursor(
                milliseconds: time, id: try token.string("id"), kind: try token.string("kind"), search: query,
                visibility: view)
        }
        let page = try await reader.list(
            search: query, visibility: view, after: cursor, limit: limit, record: id,
            bookmarksOnly: args["bookmarksOnly"] as? Bool == true)
        var value: Object = ["items": page.rows.map(\.summary)]
        if let next = page.next {
            value["cursor"] = try encoded(
                ["scope": scope, "time": next.milliseconds, "id": next.id, "kind": next.kind] as Object
            ).base64EncodedString()
        }
        return value
    }
    private func item(_ id: HistoryStore.RecordID, _ reader: HistoryReader, deleted: Bool) async throws
        -> HistoryRow
    {
        guard
            let row = try await reader.list(
                visibility: deleted ? .masked : .visible, limit: 1, record: id
            ).rows.first, row.recordID == id
        else { throw AgentError.missing }
        return row
    }
    func trace(_ id: HistoryStore.RecordID, _ model: AppModel) async throws -> Object {
        guard let reader = model.library?.reader else { throw AgentError.busy }
        guard let events = try await reader.trace(id) else { throw AgentError.missing }
        return [
            "id": id.wire,
            "events": events.map { event -> Object in
                var item: Object = ["kind": event.kind, "at": event.at]
                item["durationMs"] = event.durationMs
                return item
            },
        ]
    }
    func library(_ op: AgentOperation, _ args: Object, _ pair: AgentPair, _ model: AppModel) async throws
        -> Object
    {
        guard let library = model.library else { throw AgentError.busy }
        let reader = library.reader
        if op == .libraryList { return try await list(reader, args, pair) }
        if op == .libraryTraces {
            return try await trace(HistoryStore.RecordID(wire: args.string("id")), model)
        }
        if op == .libraryRead {
            let id = try HistoryStore.RecordID(wire: args.string("id"))
            guard let record = try await reader.get(id) else { throw AgentError.missing }
            let entry = record.value
            let token = try revision([pair.revision.wireID, id.wire, String(record.revision)])
            var offset = 0
            if let cursor = args["textCursor"] as? String {
                let parts = cursor.components(separatedBy: ".")
                guard parts.count == 2, parts[0] == token, let n = Int(parts[1]), n > 0,
                    n < max(entry.query.count, entry.response.count)
                else { throw AgentError.invalid }
                offset = n
            }
            let size = 32000
            var result: Object = [
                "id": id.wire, "source": id.source, "attemptId": entry.sourceRunID ?? entry.id.wireID,
                "status": entry.status, "createdAt": Int64(entry.createdAt.timeIntervalSince1970 * 1000),
                "prompt": String(entry.query.dropFirst(offset).prefix(size)),
                "answer": String(entry.response.dropFirst(offset).prefix(size)),
            ]
            if max(entry.query.count, entry.response.count) > offset + size {
                result["textCursor"] = token + "." + String(offset + size)
            }
            return result
        }
        guard let edit = args["edit"] as? Object else { throw AgentError.invalid }
        let change = try edit.string("change")
        let id = try HistoryStore.RecordID(wire: edit.string("id"))
        let row = try await item(id, reader, deleted: change == "restore")
        if (change == "bookmark" && row.bookmarked) || (change == "unbookmark" && !row.bookmarked) {
            throw AgentError("invalid_input", "Bookmark already in the requested state.", "No change needed.")
        }
        guard let baseline = row.revision else { throw AgentError.changed }
        let review = try revision([pair.revision.wireID, edit, baseline] as [Any])
        if op == .libraryPreview { return ["review": review, "change": change, "item": row.summary] }
        guard args["review"] as? String == review else { throw AgentError.changed }
        guard model.canMaintainLibrary else { throw AgentError.busy }
        try check(pair)
        let write = HistoryWrite(expectedRevision: baseline)
        do {
            switch change {
            case "delete": _ = try await library.writer.mask(id, write: write)
            case "restore": _ = try await library.writer.restore(id, write: write)
            case "bookmark", "unbookmark":
                _ = try await library.writer.bookmark(id, enabled: change == "bookmark", write: write)
            default: throw AgentError.invalid
            }
        } catch {
            if let latest = try? await item(id, reader, deleted: change == "restore"),
                latest.revision != baseline
            {
                throw AgentError.changed
            }
            throw AgentError.unknown
        }
        model.refreshHistory()
        guard let saved = try? await item(id, reader, deleted: change == "delete"),
            saved.revision == baseline + 1,
            change != "bookmark" || saved.bookmarked, change != "unbookmark" || !saved.bookmarked
        else { throw AgentError.unknown }
        return saved.summary
    }
}
