import Foundation

/// One inline Markdown parse. Each spoken term replaces just its original
/// whitespace and IPA with a single attachment in the displayed text.
struct AnswerDocument: Equatable {
    enum Pronunciation { case none, english }
    let content: AttributedString
    let speakers: [Speaker]

    init(_ markdown: String, pronunciation: Pronunciation = .none) {
        content =
            (try? AttributedString(
                markdown: markdown, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
            ?? AttributedString(markdown)
        speakers = pronunciation == .english && markdown.contains("/") ? Speaker.matches(in: content) : []
    }

    /// TextKit selections are half-open UTF-16 ranges, including any selected speaker.
    func sourceRange(for selection: NSRange) -> NSRange {
        func sourceOffset(_ offset: Int) -> Int {
            guard let speaker = speakers.last(where: { $0.displayIndex < offset }) else { return offset }
            return NSMaxRange(speaker.sourceRange) + (offset - speaker.displayIndex - 1)
        }
        let start = sourceOffset(selection.location)
        return NSRange(location: start, length: sourceOffset(NSMaxRange(selection)) - start)
    }

    /// Only an unlinked, bold English term followed by a plain /IPA/ can become a control.
    struct Speaker: Equatable {
        private static let ipaSymbols = "ɑɒæəɛɚɜɝɪɔʊʌʃʒθðŋɡɹɾʔɫːˈˌ"
        // Keep recognition bounded to short English expressions and their transcription.
        private static let maximumTermBytes = 80
        private static let maximumWords = 8
        private static let maximumIPASymbols = 96
        private static let markerPattern =
            #"^[ \t]+/[a-z\#(ipaSymbols).\p{M} ]{1,\#(maximumIPASymbols)}/(?![a-zA-Z0-9_/-])"#
        let word: String
        let ipa: String
        let sourceRange: NSRange
        let displayIndex: Int

        static func matches(in answer: AttributedString) -> [Self] {
            var matches: [Self] = []
            var previous: String?
            var offset = 0
            var collapsed = 0
            for run in answer.runs {
                let text = String(answer.characters[run.range])
                defer { offset += text.utf16.count }
                let intent = run[AttributeScopes.FoundationAttributes.InlinePresentationIntentAttribute.self]
                let linked = run[AttributeScopes.FoundationAttributes.LinkAttribute.self] != nil
                if let word = previous, !linked, intent == nil,
                    let marker = text.range(of: markerPattern, options: .regularExpression)
                {
                    let ipa = String(text[marker]).trimmingCharacters(in: .whitespaces)
                    // Leave ambiguous ASCII such as /tmp/ alone.
                    if ipa.rangeOfCharacter(from: CharacterSet(charactersIn: ipaSymbols)) != nil,
                        ipa.rangeOfCharacter(from: .lowercaseLetters) != nil
                    {
                        matches.append(
                            Self(
                                word: word, ipa: ipa,
                                sourceRange: NSRange(location: offset, length: text[marker].utf16.count),
                                displayIndex: offset - collapsed))
                        collapsed += text[marker].utf16.count - 1
                    }
                }
                previous =
                    !linked && intent == .stronglyEmphasized
                        && text.utf8.count <= maximumTermBytes
                        && text.range(
                            of: #"^[A-Za-z]+(?:['’ -][A-Za-z]+){0,\#(maximumWords - 1)}$"#,
                            options: .regularExpression)
                            != nil
                    ? text : nil
            }
            return matches
        }
    }
}
