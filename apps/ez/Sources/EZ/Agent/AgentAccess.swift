import Combine
import CryptoKit
import EZAgent
import Foundation

struct AgentPair: Codable, Identifiable {
    let code: String
    var id: String { code }
    var name: String { code.components(separatedBy: ".")[1] }
    var enabled = true
    var grants = Set<Grant>()
    var revision = UUID()
    var grantValues: [String: Bool] {
        Dictionary(uniqueKeysWithValues: Grant.allCases.map { ($0.rawValue, grants.contains($0)) })
    }
}

enum PermissionPreset: String, CaseIterable {
    case read = "Read"
    case prepare = "Prepare"
    case run = "Run"
    var grants: Set<Grant> {
        switch self {
        case .read: [.draft]
        case .prepare: [.draft, .prepareDraft, .settings, .showWindow]
        case .run: PermissionPreset.prepare.grants.union([.runActions])
        }
    }
}

@MainActor final class AgentAccess: ObservableObject {
    @Published private(set) var entries: [AgentPair] = []
    @Published private(set) var error: String?
    @Published private(set) var listening = false
    @Published private(set) var activity: [String: String] = [:]
    private var listener: AgentListener?
    private weak var model: AppModel?
    private let file: URL
    private let home: URL
    private let show: (String) -> Void
    private var closed = false
    private var invalidFile = false
    var runs: [UUID: (review: String, id: UUID)] = [:]
    init(model: AppModel, home: URL = AgentWire.home, show: @escaping (String) -> Void) {
        self.model = model
        self.home = home
        self.show = show
        file = model.directory.appendingPathComponent("agent-access.json")
        if FileManager.default.fileExists(atPath: file.path) {
            do {
                let pairs = try JSONDecoder().decode([AgentPair].self, from: Data(contentsOf: file))
                for pair in pairs { _ = try AgentWire.pairing(pair.code) }
                guard pairs.count <= 12, Set(pairs.map(\.name)).count == pairs.count else {
                    throw AgentError.invalid
                }
                entries = pairs
            } catch {
                invalidFile = true
                self.error = "Could not read agent permissions. Access is off."
                return
            }
        }
        updateListener()
    }
    func close() {
        closed = true
        listener?.stop()
        listener = nil
        listening = false
        runs.removeAll()
    }
    private func updateListener() {
        guard !closed else { return }
        guard entries.contains(where: \.enabled) else {
            listener?.stop()
            listener = nil
            listening = false
            return
        }
        guard listener == nil else { return }
        do {
            listener = try AgentListener(home: home) { [weak self] client in await self?.serve(client) }
            listening = true
        } catch { self.error = "EZ could not open its local socket. Check for another running EZ and retry." }
    }
    private func save(_ updated: [AgentPair]) {
        guard !closed, !invalidFile else { return }
        do {
            try JSONEncoder().encode(updated).write(to: file, options: .atomic)
            entries = updated
            runs = runs.filter { key, _ in updated.contains { $0.revision == key } }
            activity = activity.filter { code, _ in updated.contains { $0.code == code } }
            error = nil
            updateListener()
        } catch { self.error = "Permission change was not saved. Check EZ storage and try again." }
    }
    // A public invitation cannot grant access. Read only when the user opens pairing.
    func invitation() -> String? {
        let url = AgentWire.pairingRequest(in: home)
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
            attributes[.type] as? FileAttributeType == .typeRegular,
            let size = attributes[.size] as? Int, size <= 256,
            let created = attributes[.modificationDate] as? Date,
            (-600...0).contains(created.timeIntervalSinceNow),
            let code = try? String(contentsOf: url, encoding: .utf8),
            (try? AgentWire.pairing(code)) != nil, !entries.contains(where: { $0.code == code })
        else { return nil }
        return code
    }
    static let draftGrants = PermissionPreset.prepare.grants
    func apply(_ preset: PermissionPreset, to pair: AgentPair) {
        guard pair.enabled, pair.grants != preset.grants,
            let index = entries.firstIndex(where: { $0.revision == pair.revision && $0.id == pair.id })
        else { return }
        var next = entries
        next[index].grants = preset.grants
        next[index].revision = UUID()
        save(next)
    }
    func pair(_ raw: String, allowDrafts: Bool = false, requested: Bool = false) {
        if requested && invitation() != raw {
            error = "Request expired or changed. Check again."
            return
        }
        let code = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let (name, key) = try? AgentWire.pairing(code) else {
            error = "Paste the public code from ez pair."
            return
        }
        guard entries.count < 12,
            !entries.contains(where: {
                $0.name == name
                    || (try? AgentWire.pairing($0.code).1.x963Representation) == key.x963Representation
            })
        else {
            error = "Duplicate pairing or pairing limit reached. Revoke the old entry first."
            return
        }
        save(entries + [AgentPair(code: code, grants: allowDrafts ? Self.draftGrants : [])])
        if requested, entries.contains(where: { $0.code == code }) {
            let url = AgentWire.pairingRequest(in: home)
            if (try? String(contentsOf: url, encoding: .utf8)) == code {
                try? FileManager.default.removeItem(at: url)
            }
        }
    }
    func revoke(_ pair: AgentPair) { save(entries.filter { $0.id != pair.id }) }
    func toggle(_ pair: AgentPair, _ grant: Grant? = nil) {
        var next = entries
        guard let index = next.firstIndex(where: { $0.revision == pair.revision }) else { return }
        if let grant {
            if next[index].grants.contains(grant) {
                next[index].grants = next[index].grants.filter { $0 != grant && $0.parent != grant }
            } else if grant.parent.map({ pair.grants.contains($0) }) ?? true {
                next[index].grants.insert(grant)
            }
        } else {
            next[index].enabled.toggle()
        }
        next[index].revision = UUID()
        save(next)
    }
    func check(_ pair: AgentPair) throws {
        guard !closed,
            entries.contains(where: { $0.enabled && $0.revision == pair.revision && $0.code == pair.code })
        else { throw AgentError.denied }
    }
    private func serve(_ client: AgentSocket) async {
        do {
            let hello = try object(await client.readAsync())
            guard hello["protocol"] as? Int == AgentWire.version else { throw AgentError.version }
            guard !closed, listening else { throw AgentError.offline }
            if hello["status"] as? Bool == true {
                try await client.sendAsync(
                    encoded(["protocol": AgentWire.version, "listening": true, "app": "EZ"] as Object))
                return
            }
            guard let name = hello["name"] as? String,
                let pair = entries.first(where: { $0.name == name && $0.enabled })
            else { throw AgentError.denied }
            let challenge = try encoded(
                [
                    "protocol": AgentWire.version, "name": name, "revision": pair.revision.uuidString,
                    "nonce": UUID().uuidString,
                ] as Object)
            try await client.sendAsync(challenge)
            let data = try await client.readAsync()
            try check(pair)
            let body = Data(data.dropFirst(64))
            guard let proof = try? P256.Signing.ECDSASignature(rawRepresentation: data.prefix(64)),
                try AgentWire.pairing(pair.code).1.isValidSignature(proof, for: challenge + body)
            else { throw AgentError.denied }
            let request = try object(body)
            guard let command = request["command"] as? String, let op = AgentOperation(rawValue: command),
                let args = request["arguments"] as? Object
            else { throw AgentError.invalid }
            let result = try await execute(op, args, pair)
            // Withhold revoked data, but never imply an admitted write was prevented.
            do { try check(pair) } catch {
                if op.writes { throw AgentError.unknown }
                throw error
            }
            activity[pair.code] = "\(op.rawValue) · \(Date().formatted(date:.omitted,time:.standard))"
            try await client.sendAsync(encoded(result))
        } catch {
            let failure = error as? AgentError ?? AgentError.unknown
            if let data = try? encoded(failure.json) { try? await client.sendAsync(data) }
        }
    }
    func execute(_ op: AgentOperation, _ args: Object, _ pair: AgentPair) async throws -> Object {
        try check(pair)
        try op.validate(args)
        guard op.allowed(pair.grants) else { throw AgentError.denied }
        guard let model, !model.quitting else { throw AgentError.offline }
        switch op {
        case .status: return ["listening": listening, "protocol": AgentWire.version]
        case .preflight: return try preflight(pair, model)
        case .capabilities:
            return [
                "integration": pair.name,
                "operations": AgentOperation.allCases.filter { $0.allowed(pair.grants) }.map(\.tool),
                "grants": pair.grantValues,
            ]
        case .windowShow:
            guard let window = args["window"] as? String, !model.showSettings else { throw AgentError.busy }
            show(window)
            return ["window": window, "submitted": false]
        case .settingsRead, .settingsPreview, .settingsApply: return try settings(op, args, pair, model)
        case .libraryList, .libraryTraces, .libraryRead, .libraryPreview, .libraryApply:
            return try await library(op, args, pair, model)
        default: return try await workspace(op, args, pair, model)
        }
    }
}
