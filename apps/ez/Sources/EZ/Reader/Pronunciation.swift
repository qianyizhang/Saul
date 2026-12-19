import AVFAudio
import SwiftUI

/// Only an unlinked, bold English term followed by a plain /IPA/ can become a control.
struct Pronunciation: Equatable {
    private static let ipaSymbols = "ɑɒæəɛɚɜɝɪɔʊʌʃʒθðŋɡɹɾʔɫːˈˌ"
    // Keep recognition bounded to short English expressions and their transcription.
    private static let maximumTermBytes = 80
    private static let maximumWords = 8
    private static let maximumIPASymbols = 96
    private static let markerPattern =
        #"^[ \t]+/[a-z\#(ipaSymbols).\p{M} ]{1,\#(maximumIPASymbols)}/(?![a-zA-Z0-9_/-])"#
    let word: String
    let ipa: String
    let range: NSRange

    static func matches(in answer: AttributedString) -> [Self] {
        var matches: [Self] = []
        var previous: String?
        var offset = 0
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
                            range: NSRange(location: offset, length: text[marker].utf16.count)))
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

@MainActor final class PronunciationPlayer: ObservableObject {
    private var synthesizer: AVSpeechSynthesizer?
    @Published var unavailable = false

    func play(
        _ word: String, language: String,
        voiceForLanguage: (String) -> AVSpeechSynthesisVoice? = AVSpeechSynthesisVoice.init(language:)
    ) {
        stop()
        guard let voice = voiceForLanguage(language), voice.language == language else {
            unavailable = true
            return
        }
        let speech = synthesizer ?? AVSpeechSynthesizer()
        synthesizer = speech
        let utterance = AVSpeechUtterance(string: word)
        utterance.voice = voice
        speech.speak(utterance)
    }

    func stop() {
        synthesizer?.stopSpeaking(at: .immediate)
        unavailable = false
    }
}

struct PronouncedAnswer: NSViewRepresentable {
    let answer: AttributedString
    let matches: [Pronunciation]
    let play: (String, String) -> Void

    func makeNSView(context: Context) -> PronunciationTextView {
        let view = PronunciationTextView(usingTextLayoutManager: false)
        view.isEditable = false
        view.layoutManager?.delegate = view
        view.isVerticallyResizable = false
        view.drawsBackground = false
        view.textContainer?.lineFragmentPadding = 0
        view.textContainer?.widthTracksTextView = true
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }

    func updateNSView(_ view: PronunciationTextView, context: Context) {
        view.play = play
        guard view.answer != answer else { return }
        view.answer = answer
        let result = NSMutableAttributedString()
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineSpacing = AnswerMarkdown.lineSpacing
        for run in answer.runs {
            let intent =
                run[AttributeScopes.FoundationAttributes.InlinePresentationIntentAttribute.self] ?? []
            let size = DesignTokens.bodySize
            let weight: NSFont.Weight = intent.contains(.stronglyEmphasized) ? .bold : .regular
            var font =
                intent.contains(.code)
                ? NSFont.monospacedSystemFont(ofSize: size, weight: weight)
                : NSFont.systemFont(ofSize: size, weight: weight)
            if intent.contains(.emphasized) {
                font = NSFontManager.shared.convert(font, toHaveTrait: .italicFontMask)
            }
            var attributes: [NSAttributedString.Key: Any] = [
                .font: font, .foregroundColor: NSColor.labelColor, .paragraphStyle: paragraph,
            ]
            attributes[.link] = run[AttributeScopes.FoundationAttributes.LinkAttribute.self]
            if intent.contains(.strikethrough) {
                attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
            }
            result.append(
                NSAttributedString(string: String(answer.characters[run.range]), attributes: attributes))
        }
        view.setAnswer(result, matches: matches)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, nsView: PronunciationTextView, context: Context)
        -> CGSize?
    {
        guard let width = proposal.width, width.isFinite, width > 0 else { return nil }
        return CGSize(width: width, height: nsView.answerHeight(for: width))
    }
}

/// A real button at each attachment keeps keyboard focus and the full hit target as lines wrap.
final class PronunciationTextView: NSTextView, NSLayoutManagerDelegate {
    var answer: AttributedString?
    private static let speakerSize = NSSize(width: DesignTokens.spaceXl, height: 22)
    private var speakers: [(index: Int, button: NSButton, marker: NSAttributedString)] = []
    var play: ((String, String) -> Void)?

    // SwiftUI may probe several widths in any order. Measure the same storage without
    // changing the line breaks or speaker positions in the displayed text container.
    private lazy var measurement: (NSLayoutManager, NSTextContainer) = {
        let manager = NSLayoutManager()
        manager.delegate = self
        let container = NSTextContainer()
        container.lineFragmentPadding = 0
        manager.addTextContainer(container)
        textStorage?.addLayoutManager(manager)
        return (manager, container)
    }()

    // Use the same line breaks for both measurement and display. Keep the
    // speaker with the end of its word when a line wraps.
    nonisolated func layoutManager(
        _ manager: NSLayoutManager, shouldBreakLineByWordBeforeCharacterAt index: Int
    ) -> Bool {
        guard let storage = manager.textStorage, index < storage.length else { return true }
        return storage.attribute(.attachment, at: index, effectiveRange: nil) == nil
    }

    func answerHeight(for width: CGFloat) -> CGFloat {
        let (manager, container) = measurement
        container.size = CGSize(width: width, height: .greatestFiniteMagnitude)
        manager.ensureLayout(for: container)
        return ceil(manager.usedRect(for: container).height)
    }

    func setAnswer(_ result: NSMutableAttributedString, matches: [Pronunciation]) {
        for speaker in speakers { speaker.button.removeFromSuperview() }
        speakers.removeAll()
        let size = Self.speakerSize
        let font = NSFont.systemFont(ofSize: DesignTokens.bodySize)
        let baseline = ((font.capHeight - size.height) / 2).rounded()
        var removed = 0
        for term in matches {
            let index = term.range.location - removed
            let attachment = NSTextAttachment()
            attachment.image = NSImage(size: size)
            attachment.bounds = CGRect(origin: CGPoint(x: 0, y: baseline), size: size)
            let range = NSRange(location: index, length: term.range.length)
            let marker = result.attributedSubstring(from: range)
            result.replaceCharacters(in: range, with: NSAttributedString(attachment: attachment))
            removed += term.range.length - 1

            let label = "Pronounce \(term.word)"
            let button = NSButton(title: term.word, target: self, action: #selector(pronounce(_:)))
            button.image = NSImage(
                systemSymbolName: NativeSymbol.pronounce.rawValue, accessibilityDescription: label)
            button.imagePosition = .imageOnly
            button.isBordered = false
            button.contentTintColor = NSColor(AppStyle.accent)
            button.setAccessibilityLabel(label)
            button.toolTip = "\(label) · US \(term.ipa) · Right-click for UK"
            let menu = NSMenu()
            let british = menu.addItem(
                withTitle: "Pronounce in British English",
                action: #selector(pronounceBritish(_:)), keyEquivalent: "")
            british.target = self
            british.representedObject = term.word
            button.menu = menu
            addSubview(button)
            speakers.append((index, button, marker))
        }
        textStorage?.setAttributedString(result)
        needsLayout = true
    }

    // The speaker occupies one UTF-16 position. Restore only selected markers,
    // from right to left so earlier offsets stay valid, including after emoji.
    override var writablePasteboardTypes: [NSPasteboard.PasteboardType] { [.rtf, .string] }

    override func writeSelection(to pasteboard: NSPasteboard, type: NSPasteboard.PasteboardType) -> Bool {
        guard let textStorage, writablePasteboardTypes.contains(type) else { return false }
        let selection = NSMutableAttributedString()
        for range in selectedRanges.map(\.rangeValue) where range.length > 0 {
            let part = NSMutableAttributedString(
                attributedString: textStorage.attributedSubstring(from: range))
            for speaker in speakers.reversed() where NSLocationInRange(speaker.index, range) {
                part.replaceCharacters(
                    in: NSRange(location: speaker.index - range.location, length: 1), with: speaker.marker)
            }
            if selection.length > 0 { selection.append(NSAttributedString(string: "\n")) }
            selection.append(part)
        }
        guard selection.length > 0 else { return false }
        if type == .string { return pasteboard.setString(selection.string, forType: type) }
        guard
            let data = selection.rtf(
                from: NSRange(location: 0, length: selection.length), documentAttributes: [:])
        else { return false }
        return pasteboard.setData(data, forType: type)
    }

    @objc private func pronounce(_ sender: NSButton) { play?(sender.title, "en-US") }
    @objc private func pronounceBritish(_ sender: NSMenuItem) {
        if let word = sender.representedObject as? String { play?(word, "en-GB") }
    }

    override func layout() {
        super.layout()
        guard let manager = layoutManager, let container = textContainer else { return }
        let size = Self.speakerSize
        for (index, button, _) in speakers {
            let glyph = manager.glyphIndexForCharacter(at: index)
            let rect = manager.boundingRect(forGlyphRange: NSRange(location: glyph, length: 1), in: container)
            let origin = CGPoint(
                x: (rect.minX + textContainerOrigin.x).rounded(),
                y: (rect.midY + textContainerOrigin.y - size.height / 2).rounded())
            button.frame = CGRect(origin: origin, size: size)
        }
    }
}
