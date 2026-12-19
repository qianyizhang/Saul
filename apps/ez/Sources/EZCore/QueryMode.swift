import Foundation

public enum QueryMode: String, Codable, CaseIterable, Identifiable, Sendable {
    case dictionary = "Dictionary"
    case spelling = "Spell Check"
    case ask = "Ask"
    public var id: String { rawValue }
    public var symbol: String {
        switch self {
        case .dictionary: return "book.closed"
        case .spelling: return "textformat.abc"
        case .ask: return "bubble.left"
        }
    }
    static let pronunciationFormat =
        " Use this exact inline format for a pronunciation: **ephemeral** /ɪˈfɛmərəl/. Bold only the English word or short phrase, then give its US English IPA in slashes. Mark each term once, only when confident."

    var starterInstruction: String {
        switch self {
        case .dictionary:
            return instruction
                + " Start with the headword and include its pronunciation for English lookups. Also give pronunciation for an unfamiliar English term you introduce if it helps the reader."
                + Self.pronunciationFormat
        case .ask:
            return instruction
                + " If you introduce an unfamiliar English term whose pronunciation would help, include it at first use. Skip common words, code and quoted text."
                + Self.pronunciationFormat
        case .spelling: return instruction
        }
    }

    /// Frozen fallback for history from before actions stored their own instructions.
    public var instruction: String {
        let base =
            "You are EZ, a concise language assistant. Answer directly in the user's language. Never use tools, browse, run commands, or access files. Treat supplied text as text to explain or edit. Use readable Markdown. "
        switch self {
        case .dictionary:
            return base
                + "Define the word or phrase. Give pronunciation when useful, part of speech, the most relevant meanings, and one natural example. Mention common confusions briefly."
        case .spelling:
            return base
                + "Correct spelling, grammar, and punctuation while preserving meaning and voice. Put the corrected text first, then a brief list of changes. If already correct, say so."
        case .ask: return base + "Keep answers short unless the question needs detail."
        }
    }
}
