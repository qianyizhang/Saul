import Foundation
import SaulTestSupport

@testable import EZCore

private struct TemplateContract: Decodable {
    struct Valid: Decodable {
        let name: String
        let template: String
        let values: [String: String]
        let output: String
    }
    struct Missing: Decodable {
        let template: String
        let values: [String: String]
    }
    let version: Int
    let valid: [Valid]
    let invalid: [String]
    let missing: [Missing]
}

private struct FollowUpCase: Decodable {
    enum Outcome: String, Decodable { case accepted, question, answer, conversation }
    let name: String
    let answer: String
    let question: String
    let expected: Outcome
    let copies, originalUnits: Int?
    let suffix: String?
    let completed, draw: Bool?
}

@MainActor func sharedContractChecks() -> [CheckCase] {
    [
        CheckCase("shared contract: follow-up eligibility, exchange and UTF-16 boundaries") { _ in
            let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                .appendingPathComponent("../../../../contracts/fixtures/follow-ups.json").standardizedFileURL
            let cases = try JSONDecoder().decode([FollowUpCase].self, from: Data(contentsOf: url))
            let f = RecipeFixture()
            for item in cases {
                let question = String(repeating: item.question, count: item.copies ?? 1) + (item.suffix ?? "")
                let original = String(repeating: "x", count: item.originalUnits ?? 1)
                var entry = HistoryEntry(
                    mode: .ask, query: original, model: f.preset.model,
                    effort: f.preset.effort, requestedServiceTier: nil)
                entry.presetSnapshot = f.preset
                entry.response = item.answer
                entry.status = item.completed == false ? "running" : "completed"
                if item.draw == true { entry.sourceCapability = .draw }
                let followUp = FollowUp(entry)
                try expectEqual(followUp.issue != nil, item.expected == .answer, item.name)
                try expectEqual(
                    FollowUp.questionIssue(question) != nil, item.expected == .question, item.name)
                let prepare = { try followUp.prepare(question, models: [f.option], provider: .chatGPTPlan) }
                if item.expected == .accepted {
                    let next = try prepare()
                    try expectEqual(next.parentID, entry.id, item.name)
                    try expectEqual(next.followUpQuestion, question, item.name)
                    try expectEqual(
                        next.query,
                        original + "\n\n--- Previous answer ---\n" + item.answer
                            + "\n\n--- Follow-up question ---\n" + question, item.name)
                } else {
                    do {
                        _ = try prepare()
                        throw CheckFailure(item.name)
                    } catch let error as EZError {
                        if item.expected == .conversation {
                            try expect(error.localizedDescription.contains("too long"), item.name)
                        }
                    }
                }
            }
        },
        CheckCase("shared contract: literal preparation, invalid syntax and missing inputs") { _ in
            let fixture = URL(fileURLWithPath: #filePath)
                .deletingLastPathComponent()
                .appendingPathComponent("../../../../contracts/fixtures/templates.json")
                .standardizedFileURL
            let contract = try JSONDecoder().decode(
                TemplateContract.self, from: Data(contentsOf: fixture))
            try expectEqual(contract.version, 1, "Unknown shared template contract")
            for entry in contract.valid {
                try expectEqual(
                    try PromptTemplate(entry.template).render(entry.values), entry.output, entry.name)
            }
            for template in contract.invalid {
                try expectThrows(EZError.self) { _ = try PromptTemplate(template) }
            }
            for entry in contract.missing {
                try expectThrows(EZError.self) {
                    _ = try PromptTemplate(entry.template).render(entry.values)
                }
            }
        },
    ]
}
