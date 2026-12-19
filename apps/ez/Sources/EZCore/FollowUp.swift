import Foundation
import SaulNativeValues

/// Derives a new text request from a saved answer without modifying the original.
public struct FollowUp {
    private static let questionLimit = 2_000
    private static let conversationLimit = 120_000

    public let answer: HistoryEntry
    public let preset: ModelPreset

    public init(_ answer: HistoryEntry) {
        self.answer = answer
        preset =
            answer.presetSnapshot
            ?? ModelPreset(
                name: "Saved", model: answer.model, effort: answer.effort,
                fast: answer.requestedServiceTier != nil)
    }

    public var issue: String? {
        guard answer.sourceID == nil else { return "Open this saved request in Saul to ask a follow-up." }
        guard answer.capability == .write else { return "Reuse to prepare another image action." }
        guard answer.status == "completed", Self.nonblank(answer.response) else {
            return "Wait for a saved, completed answer before asking a follow-up."
        }
        return nil
    }

    private static func nonblank(_ value: String) -> Bool {
        value.unicodeScalars.contains { !$0.properties.isWhitespace }
    }

    public static func questionIssue(_ question: String) -> String? {
        if question.utf16.count > questionLimit {
            return "Use up to \(questionLimit.formatted()) characters."
        }
        return nonblank(question) ? nil : "Enter a follow-up question."
    }

    public func prepare(_ question: String, models: [ConnectionModel], provider: GenerationProviderID)
        throws -> HistoryEntry
    {
        if let issue = issue ?? Self.questionIssue(question) { throw EZError(issue) }
        if let issue = preset.availabilityError(in: models, provider: provider) { throw EZError(issue) }
        let prompt =
            answer.query + "\n\n--- Previous answer ---\n" + answer.citedResponse
            + "\n\n--- Follow-up question ---\n" + question
        guard prompt.utf16.count <= Self.conversationLimit else {
            throw EZError("This conversation is too long. Start a new lookup.")
        }
        var entry = HistoryEntry(
            mode: .ask, query: prompt, model: answer.model, effort: answer.effort,
            requestedServiceTier: answer.requestedServiceTier)
        let systemPrompt =
            answer.usesWebSearch
            ? "Answer the follow-up using web search. Cite sources inline and distinguish current sources from the saved context."
            : QueryMode.ask.starterInstruction
                + " Answer the latest follow-up question using the earlier exchange as context."
        entry.instructions = systemPrompt
        entry.followUpQuestion = question
        entry.parentID = answer.id
        entry.presetSnapshot = preset
        entry.actionSnapshot = Action(
            name: "Follow-up", presetID: preset.id, systemPrompt: systemPrompt, template: "{{text}}",
            legacyMode: .ask,
            webSearch: answer.usesWebSearch)
        entry.inputValues = ["text": prompt]
        return entry
    }
}
