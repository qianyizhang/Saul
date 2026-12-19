import SwiftUI

struct AnswerText: View {
    static let lineSpacing: CGFloat = 6
    let document: AnswerDocument

    init(_ markdown: String, pronunciation: AnswerDocument.Pronunciation = .none) {
        document = AnswerDocument(markdown, pronunciation: pronunciation)
    }
    @StateObject private var player = PronunciationPlayer()
    var body: some View {
        if document.speakers.isEmpty {
            Text(document.content).font(AppStyle.body).lineSpacing(Self.lineSpacing).textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            InteractiveAnswer(
                document: document, play: { [player] in player.play($0, language: $1) }
            )
            .frame(maxWidth: .infinity, alignment: .leading)
            .onDisappear { player.stop() }
            if player.unavailable {
                AppNotice(
                    message: "This English voice is unavailable. Add it in macOS Accessibility settings.",
                    tone: .warning)
            }
        }
    }
}

struct InteractiveAnswer: NSViewRepresentable {
    let document: AnswerDocument
    let play: (String, String) -> Void

    func makeNSView(context: Context) -> AnswerTextView {
        let view = AnswerTextView(usingTextLayoutManager: false)
        view.isEditable = false
        view.layoutManager?.delegate = view
        view.isVerticallyResizable = false
        view.drawsBackground = false
        view.textContainer?.lineFragmentPadding = 0
        view.textContainer?.widthTracksTextView = true
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }

    func updateNSView(_ view: AnswerTextView, context: Context) {
        view.play = play
        view.display(document)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, nsView: AnswerTextView, context: Context)
        -> CGSize?
    {
        guard let width = proposal.width, width.isFinite, width > 0 else { return nil }
        return CGSize(width: width, height: nsView.answerHeight(for: width))
    }
}

/// A real button at each attachment keeps keyboard focus and the full hit target as lines wrap.
final class AnswerTextView: NSTextView, NSLayoutManagerDelegate {
    private var document: AnswerDocument?
    private var source = NSAttributedString(string: "")
    // The attachment fits within a body line and its interline spacing.
    private static let speakerSize = NSSize(
        width: DesignTokens.spaceXl, height: DesignTokens.bodySize + AnswerText.lineSpacing)
    private var speakers: [(index: Int, button: NSButton)] = []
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

    private static func formatted(_ answer: AttributedString) -> NSAttributedString {
        let result = NSMutableAttributedString()
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineSpacing = AnswerText.lineSpacing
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
        return result
    }

    func display(_ document: AnswerDocument) {
        guard self.document != document else { return }
        self.document = document
        source = Self.formatted(document.content)
        let result = NSMutableAttributedString(attributedString: source)
        for speaker in speakers { speaker.button.removeFromSuperview() }
        speakers.removeAll()
        let size = Self.speakerSize
        let font = NSFont.systemFont(ofSize: DesignTokens.bodySize)
        let baseline = ((font.capHeight - size.height) / 2).rounded()
        for term in document.speakers.reversed() {
            let attachment = NSTextAttachment()
            attachment.image = NSImage(size: size)
            attachment.bounds = CGRect(origin: CGPoint(x: 0, y: baseline), size: size)
            result.replaceCharacters(in: term.sourceRange, with: NSAttributedString(attachment: attachment))
        }
        for term in document.speakers {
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
            speakers.append((term.displayIndex, button))
        }
        textStorage?.setAttributedString(result)
        needsLayout = true
    }

    override var writablePasteboardTypes: [NSPasteboard.PasteboardType] { [.rtf, .string] }

    override func writeSelection(to pasteboard: NSPasteboard, type: NSPasteboard.PasteboardType) -> Bool {
        guard let document, writablePasteboardTypes.contains(type) else { return false }
        let selection = NSMutableAttributedString()
        for range in selectedRanges.map(\.rangeValue) where range.length > 0 {
            let part = source.attributedSubstring(from: document.sourceRange(for: range))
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
        for (index, button) in speakers {
            let glyph = manager.glyphIndexForCharacter(at: index)
            let rect = manager.boundingRect(forGlyphRange: NSRange(location: glyph, length: 1), in: container)
            let origin = CGPoint(
                x: (rect.minX + textContainerOrigin.x).rounded(),
                y: (rect.midY + textContainerOrigin.y - size.height / 2).rounded())
            button.frame = CGRect(origin: origin, size: size)
        }
    }
}
