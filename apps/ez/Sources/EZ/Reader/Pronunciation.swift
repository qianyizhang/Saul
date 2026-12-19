import AVFAudio
import SwiftUI

/// Only an unlinked, bold English term followed by a plain /IPA/ can become a control.
struct Pronunciation: Equatable {
    private static let ipaSymbols = "ɑɒæəɛɚɜɝɪɔʊʌʃʒθðŋɡɹɾʔɫːˈˌ"
    private static let markerPattern =
        #"^[ \t]+/[a-z\#(ipaSymbols).\p{M} ]{1,96}/(?![a-zA-Z0-9_/-])"#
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
                    && text.utf8.count <= 80
                    && text.range(of: #"^[A-Za-z]+(?:['’ -][A-Za-z]+){0,7}$"#, options: .regularExpression)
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
        paragraph.lineSpacing = 6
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
final class PronunciationTextView: NSTextView {
    var answer: AttributedString?
    private var speakers: [(index: Int, button: NSButton)] = []
    var play: ((String, String) -> Void)?

    // SwiftUI may probe several widths in any order. Measure the same storage without
    // changing the line breaks or speaker positions in the displayed text container.
    private lazy var measurement: (NSLayoutManager, NSTextContainer) = {
        let manager = NSLayoutManager()
        let container = NSTextContainer()
        container.lineFragmentPadding = 0
        manager.addTextContainer(container)
        textStorage?.addLayoutManager(manager)
        return (manager, container)
    }()

    func answerHeight(for width: CGFloat) -> CGFloat {
        let (manager, container) = measurement
        container.size = CGSize(width: width, height: .greatestFiniteMagnitude)
        manager.ensureLayout(for: container)
        return ceil(manager.usedRect(for: container).height)
    }

    func setAnswer(_ result: NSMutableAttributedString, matches: [Pronunciation]) {
        for speaker in speakers { speaker.button.removeFromSuperview() }
        speakers.removeAll()
        var removed = 0
        for term in matches {
            let index = term.range.location - removed
            let attachment = NSTextAttachment()
            attachment.image = NSImage(size: NSSize(width: 24, height: 22))
            attachment.bounds = CGRect(x: 0, y: -5, width: 24, height: 22)
            result.replaceCharacters(
                in: NSRange(location: index, length: term.range.length),
                with: NSAttributedString(attachment: attachment))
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
            speakers.append((index, button))
        }
        textStorage?.setAttributedString(result)
        needsLayout = true
    }

    @objc private func pronounce(_ sender: NSButton) { play?(sender.title, "en-US") }
    @objc private func pronounceBritish(_ sender: NSMenuItem) {
        if let word = sender.representedObject as? String { play?(word, "en-GB") }
    }

    override func layout() {
        super.layout()
        guard let manager = layoutManager, let container = textContainer else { return }
        for (index, button) in speakers {
            let glyph = manager.glyphIndexForCharacter(at: index)
            let rect = manager.boundingRect(forGlyphRange: NSRange(location: glyph, length: 1), in: container)
            button.frame =
                CGRect(
                    x: rect.minX + textContainerOrigin.x,
                    y: rect.midY + textContainerOrigin.y - 11, width: 24, height: 22
                ).integral
        }
    }
}
