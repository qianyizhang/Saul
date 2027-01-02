import CryptoKit
import Foundation

public typealias Object = [String: Any]
public struct AgentError: Error, Sendable {
    public let code: String
    public let message: String
    public let recovery: String
    public init(
        _ code: String, _ message: String,
        _ recovery: String = "Inspect status and read current state before retrying."
    ) {
        self.code = code
        self.message = message
        self.recovery = recovery
    }
    public var json: Object { ["code": code, "error": message, "recovery": recovery] }
    public static let invalid = AgentError(
        "invalid_input", "Invalid command or arguments.", "Use ez tools for the supported input schema.")
    public static let denied = AgentError(
        "permission_denied", "EZ access denied.",
        "Ask the user to check this pairing in EZ Settings → Preferences → Agent access.")
    public static let changed = AgentError(
        "conflict", "The reviewed state changed.", "Read the latest state and preview again.")
    public static let busy = AgentError(
        "busy", "EZ is busy or the draft is occupied.", "Keep the current work intact and wait for the user.")
    public static let missing = AgentError(
        "not_found", "The requested item is unavailable.", "Refresh the authorized inventory.")
    public static let unknown = AgentError("outcome_unknown", "No verified outcome from EZ.")
    public static let offline = AgentError(
        "app_not_running", "No running EZ listener.",
        "Open EZ and enable Agent access in Settings → Preferences.")
    public static let version = AgentError(
        "version_mismatch", "EZ protocol mismatch.",
        "Update the EZ app and its CLI together, then relaunch EZ.")
}

public enum Grant: String, CaseIterable, Codable, Sendable {
    case createLocalActions, createSharedActions
    case settings, editSettings, editSharedActions, library, organizeLibrary, draft, prepareDraft, showWindow,
        runActions
    public var parent: Grant? {
        switch self {
        case .createLocalActions, .createSharedActions, .editSettings, .editSharedActions: return .settings
        case .prepareDraft, .runActions: return .draft
        case .organizeLibrary: return .library
        default: return nil
        }
    }
}

public enum AgentOperation: String, CaseIterable, Sendable {
    case status, capabilities, preflight
    case settingsRead = "settings read"
    case settingsPreview = "settings preview"
    case settingsApply = "settings apply"
    case libraryList = "library list"
    case libraryTraces = "library traces"
    case libraryRead = "library read"
    case libraryPreview = "library preview"
    case libraryApply = "library apply"
    case draftRead = "draft read"
    case draftPrepare = "draft prepare"
    case windowShow = "window show"
    case actionsPreview = "actions preview"
    case actionsRun = "actions run"
    case actionsTraces = "actions traces"
    case actionsStatus = "actions status"
    case actionsStop = "actions stop"
    public var tool: String { "ez_" + rawValue.replacingOccurrences(of: " ", with: "_") }
    public var writes: Bool {
        switch self {
        case .settingsApply, .libraryApply, .draftPrepare, .windowShow, .actionsRun, .actionsStop: return true
        default: return false
        }
    }
    public func allowed(_ grants: Set<Grant>) -> Bool {
        switch self {
        case .status, .capabilities, .preflight: return true
        case .settingsRead, .settingsPreview: return grants.contains(.settings)
        case .settingsApply:
            return grants.contains(.settings)
                && !grants.isDisjoint(with: [
                    .createLocalActions, .createSharedActions, .editSettings, .editSharedActions,
                ])
        case .libraryList, .libraryTraces, .libraryRead, .libraryPreview: return grants.contains(.library)
        case .libraryApply: return grants.isSuperset(of: [.library, .organizeLibrary])
        case .draftRead: return grants.contains(.draft)
        case .draftPrepare: return grants.isSuperset(of: [.draft, .prepareDraft])
        case .windowShow: return grants.contains(.showWindow)
        default: return grants.isSuperset(of: [.draft, .runActions])
        }
    }
    public var summary: String {
        switch self {
        case .status: return "Check EZ listener and protocol version without reading personal data."
        case .capabilities: return "Inspect this pairing’s current grants and available operations."
        case .preflight:
            return "Check grants, text Actions, lookup view and draft readiness without prompts or inputs."
        case .settingsRead:
            return "Inspect saved Actions and Model Presets. Supply actionId for prompt details."
        case .settingsPreview:
            return
                "Preview a text Action edit or createAction with an explicit scope and Write preset. Shared changes affect Saul."
        case .settingsApply: return "Apply exactly the previewed edit with its review token."
        case .libraryList:
            return "List saved Saul and EZ records on this Mac. Continue with cursor and unchanged filters."
        case .libraryTraces:
            return "Read up to ten recent events for the same visible attempt as library read, without text."
        case .actionsTraces:
            return "Read up to ten saved events for this pairing’s runId from actions status, without output."
        case .libraryRead: return "Read saved text from a visible Library entry."
        case .libraryPreview: return "Review a bookmark or reversible deletion or restore."
        case .libraryApply:
            return "Apply one reviewed Library change. Deleted entries are retained for 365 days."
        case .draftRead:
            return
                "Inspect the retained draft, lookup view, revision, inputs, readiness and effective Model Preset."
        case .draftPrepare:
            return
                "Prepare a model-backed text Action without search or images. Pass revision from draft read. Never submits. Only replace occupied text with explicit user authorization."
        case .windowShow:
            return
                "Open Quick Lookup (quick) or the main window (main) in the current view. Keeps the draft and selected answer. Never submits."
        case .actionsPreview:
            return
                "Review the retained text draft, Action and Model Preset before sending. Check ready and submitted."
        case .actionsRun:
            return "Send the reviewed draft to its model and save the result in Library. May incur charges."
        case .actionsStatus:
            return "Check this pairing’s latest run in this session. Supply runId to require a specific run."
        case .actionsStop: return "Stop this pairing’s active run."
        }
    }
    private var spec: Fields {
        switch self {
        case .status, .capabilities, .preflight, .draftRead, .actionsPreview: return [:]
        case .settingsRead: return ["actionId?": .text]
        case .settingsPreview, .settingsApply:
            var fields: Fields = [
                "edit": .oneOf([
                    .object([
                        "kind": .choice(["action"]), "actionId": .text,
                        "patch": .object([
                            "name?": .text, "instructions?": .text, "template?": .text, "presetId?": .text,
                        ]),
                    ]),
                    .object([
                        "kind": .choice(["createAction"]), "scope": .choice(["local", "shared"]),
                        "name": .text, "presetId": .text, "instructions": .text, "template?": .text,
                    ]),
                ])
            ]
            if self == .settingsApply { fields["review"] = .text }
            return fields
        case .libraryList:
            return [
                "id?": .text, "query?": .text, "deleted?": .boolean, "bookmarksOnly?": .boolean,
                "cursor?": .text, "limit?": .limit,
            ]
        case .libraryTraces: return ["id": .text]
        case .libraryRead: return ["id": .text, "textCursor?": .text]
        case .libraryPreview, .libraryApply:
            var fields: Fields = [
                "edit": .object([
                    "id": .text, "change": .choice(["bookmark", "unbookmark", "delete", "restore"]),
                ])
            ]
            if self == .libraryApply { fields["review"] = .text }
            return fields
        case .draftPrepare:
            return [
                "revision": .text, "actionId": .text, "presetId?": .text, "values": .values,
                "replace?": .boolean,
            ]
        case .windowShow: return ["window": .choice(["quick", "main"])]
        case .actionsRun: return ["review": .text]
        case .actionsStatus: return ["runId?": .text]
        case .actionsStop, .actionsTraces: return ["runId": .text]
        }
    }
    public var commandSchema: Object {
        schema.merging(["command": rawValue]) { _, command in command }
    }
    public var schema: Object {
        [
            "name": tool, "description": summary, "inputSchema": Field.object(spec).schema,
            "annotations": ["readOnlyHint": !writes],
        ]
    }
    public func validate(_ args: Object) throws { try Field.object(spec).check(args) }
}
private typealias Fields = [String: Field]
private enum Field {
    case text, boolean, limit, values
    case choice([String])
    case oneOf([Field])
    case object(Fields)
    var schema: Object {
        switch self {
        case .text: return ["type": "string"]
        case .boolean: return ["type": "boolean"]
        case .limit: return ["type": "integer", "minimum": 1, "maximum": 50]
        case .values: return ["type": "object", "additionalProperties": ["type": "string"]]
        case .oneOf(let variants): return ["oneOf": variants.map(\.schema)]
        case .choice(let items): return ["type": "string", "enum": items]
        case .object(let fields):
            var properties: Object = [:]
            for (key, value) in fields {
                properties[key.replacingOccurrences(of: "?", with: "")] = value.schema
            }
            return [
                "type": "object", "properties": properties, "additionalProperties": false,
                "required": fields.keys.filter { !$0.hasSuffix("?") }.sorted(),
            ]
        }
    }
    func check(_ value: Any) throws {
        switch self {
        case .text: guard value is String else { throw AgentError.invalid }
        case .oneOf(let variants):
            guard variants.filter({ (try? $0.check(value)) != nil }).count == 1 else {
                throw AgentError.invalid
            }
        case .choice(let choices):
            guard let s = value as? String, choices.contains(s) else { throw AgentError.invalid }
        case .boolean:
            guard CFGetTypeID(value as CFTypeRef) == CFBooleanGetTypeID() else { throw AgentError.invalid }
        case .limit:
            guard CFGetTypeID(value as CFTypeRef) != CFBooleanGetTypeID(), let n = value as? Int,
                (1...50).contains(n)
            else { throw AgentError.invalid }
        case .values: guard value is [String: String] else { throw AgentError.invalid }
        case .object(let fields):
            guard var args = value as? Object else { throw AgentError.invalid }
            for (field, kind) in fields {
                let optional = field.hasSuffix("?")
                if let v = args.removeValue(forKey: optional ? String(field.dropLast()) : field) {
                    try kind.check(v)
                } else if !optional {
                    throw AgentError.invalid
                }
            }
            guard args.isEmpty else { throw AgentError.invalid }
        }
    }
}

public func encoded(_ object: Any) throws -> Data {
    try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes])
}
public func object(_ data: Data) throws -> Object {
    guard let result = (try? JSONSerialization.jsonObject(with: data)) as? Object else {
        throw AgentError.invalid
    }
    return result
}
public func revision(_ object: Any) throws -> String {
    try SHA256.hash(data: encoded(object)).map { String(format: "%02x", $0) }.joined()
}
