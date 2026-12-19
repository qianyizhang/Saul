import Foundation
import SaulNativeValues

public struct HistoryEntry: Codable, Identifiable, Equatable, Sendable {
    public var sourceID: String?
    public var sourceRunID: String?
    public var sourceCapability: ActionCapability?
    public var sourceImageOptions: ImageOptions?
    public var sourceText: String?
    public var sourceURL: String?
    public var sourceTitle: String?
    public var schemaVersion = 1
    public var id = UUID()
    public var createdAt = Date()
    public var mode: QueryMode
    public var query: String
    public var response = ""
    public var model: String
    public var effort: String
    public var requestedServiceTier: String?
    public var actualServiceTier: String?
    public var status = "pending"
    public var error: String?
    public var durationSeconds: Double?
    public var metrics: ResponseMetrics?
    public var actionSnapshot: Action?
    public var presetSnapshot: ModelPreset?
    public var inputValues: [String: String]?
    /// nil preserves the legacy mode instruction; empty means the action prompt is complete.
    public var instructions: String?
    public var followUpQuestion: String?
    public var parentID: UUID?
    /// Native lookup whose saved input admitted this attempt.
    public var admissionSourceID: String?
    public var storedImage = false
    /// Retained only for an unsaved image; saved bytes live in SQLite.
    public var imageData: Data?
    public var inputImage: ImageAttachment?
    public internal(set) var transientFailure = false
    public internal(set) var observedRevision: Int64?
    public var citations: [WebCitation]?
    public var webSearchCompleted: Bool?
    public var connectionSnapshot: ConnectionDefinition?
    private enum CodingKeys: String, CodingKey, CaseIterable {
        case sourceID, sourceText, sourceURL, sourceTitle
        case schemaVersion, id, createdAt, mode, query, response, model, effort
        case requestedServiceTier, actualServiceTier, status, error, durationSeconds, metrics
        case actionSnapshot = "recipeSnapshot"
        case presetSnapshot, inputValues, instructions, followUpQuestion, parentID,
            connectionSnapshot, inputImage, citations, webSearchCompleted, admissionSourceID
    }
    static let snapshotFieldNames = Set(CodingKeys.allCases.map(\.rawValue))

    public var capability: ActionCapability {
        sourceCapability ?? actionSnapshot?.capability ?? presetSnapshot?.capability ?? .write
    }
    public var imageOptions: ImageOptions {
        presetSnapshot?.imageOptions ?? sourceImageOptions ?? ImageOptions()
    }
    public var hasImage: Bool { capability == .draw && (storedImage || imageData != nil) }
    public init(mode: QueryMode, query: String, model: String, effort: String, requestedServiceTier: String?)
    {
        self.mode = mode
        self.query = query
        self.model = model
        self.effort = effort
        self.requestedServiceTier = requestedServiceTier
    }
    public var serviceDescription: String {
        let requested = requestedServiceTier == nil ? "Standard requested" : "Fast requested"
        return actualServiceTier.map { "\(requested) · Served: \($0)" } ?? requested
    }
    private var actionPresentation: HistoryActionPresentation {
        HistoryActionPresentation(
            recordID: recordID, mode: mode, name: actionSnapshot?.name,
            capability: actionSnapshot?.capability, legacyMode: actionSnapshot?.legacyMode)
    }
    public var actionName: String { actionPresentation.name }
    public var actionSymbol: String { actionPresentation.symbol }
    public var displayQuery: String {
        sourceText
            ?? Self.displayQuery(
                query: query, question: followUpQuestion, template: actionSnapshot?.template,
                values: inputValues)
    }

    static func displayQuery(query: String, question: String?, template: String?, values: [String: String]?)
        -> String
    {
        if let question { return question }
        guard let template, let values, let fields = try? PromptTemplate(template).fields else {
            return query
        }
        return fields.compactMap { values[$0] }.joined(separator: " · ")
    }
    public static let followUpQuestionLimit = 2_000
    private static let conversationLimit = 120_000

    public var supportsFollowUp: Bool {
        sourceID == nil && capability == .write && status == "completed"
            && response.contains { !$0.isWhitespace }
    }

    public static func validFollowUpQuestion(_ question: String) -> Bool {
        question.utf16.count <= followUpQuestionLimit && question.contains { !$0.isWhitespace }
    }

    public func prepareFollowUp(_ question: String, models: [ConnectionModel], provider: GenerationProviderID)
        throws -> HistoryEntry
    {
        guard sourceID == nil else { throw EZError("Open this saved request in Saul to ask a follow-up.") }
        guard capability == .write else { throw EZError("Reuse to prepare another image action.") }
        guard supportsFollowUp else {
            throw EZError("Wait for a saved, completed answer before asking a follow-up.")
        }
        guard Self.validFollowUpQuestion(question) else {
            throw EZError(
                "Enter a follow-up question of up to \(Self.followUpQuestionLimit.formatted()) characters.")
        }
        let preset =
            presetSnapshot
            ?? ModelPreset(name: "Saved", model: model, effort: effort, fast: requestedServiceTier != nil)
        if let issue = preset.availabilityError(in: models, provider: provider) { throw EZError(issue) }
        let prompt =
            query + "\n\n--- Previous answer ---\n" + citedResponse
            + "\n\n--- Follow-up question ---\n" + question
        guard prompt.utf16.count <= Self.conversationLimit else {
            throw EZError("This conversation is too long. Start a new lookup.")
        }
        var entry = HistoryEntry(
            mode: .ask, query: prompt, model: model, effort: effort,
            requestedServiceTier: requestedServiceTier)
        let systemPrompt =
            usesWebSearch
            ? "Answer the follow-up using web search. Cite sources inline and distinguish current sources from the saved context."
            : QueryMode.ask.starterInstruction
                + " Answer the latest follow-up question using the earlier exchange as context."
        entry.instructions = systemPrompt
        entry.followUpQuestion = question
        entry.parentID = id
        entry.presetSnapshot = preset
        entry.actionSnapshot = Action(
            name: "Follow-up", presetID: preset.id, systemPrompt: systemPrompt, template: "{{text}}",
            legacyMode: .ask,
            webSearch: usesWebSearch)
        entry.inputValues = ["text": prompt]
        return entry
    }
    public var usesWebSearch: Bool { actionSnapshot?.webSearch == true }
    public var citedResponse: String {
        let text =
            sourceID == nil
            ? response
            : response.replacingOccurrences(
                of: #"(?s)<term\b[^>]*>(.*?)</term>"#, with: "$1", options: .regularExpression)
        return WebCitation.markdown(text, citations: citations ?? [])
    }
    public var markdown: String {
        let recordedInstructions = instructions ?? ""
        let systemPrompt =
            recordedInstructions.isEmpty ? "" : "\n\n## Instructions\n\n\(recordedInstructions)"
        return
            "# \(actionName)\n\n\(createdAt.formatted()) · \(model) · \(effort) · \(serviceDescription) · \(status)\n\n## Query\n\n\(displayQuery)\(systemPrompt)\n\n## Compiled prompt\n\n\(query)\n\n## Response\n\n\(citedResponse)\n"
            + (error.map { "\nError: \($0)\n" } ?? "")
    }
}
