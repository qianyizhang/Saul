import Foundation

/// Fit a settled answer once. Streaming and reflow cannot continually resize the panel.
struct QuickLookupLayout: Equatable {
    static let defaultWidth: CGFloat = 460
    static let minimumWidth: CGFloat = 420
    static let initialHeight: CGFloat = 280
    // Reading space is a deliberate viewport choice (about seven body lines
    // at minimum, thirteen by default). It excludes the measured controls.
    static let minimumReaderHeight: CGFloat = 168
    private static let preferredReaderHeight: CGFloat = 312
    static let maximumNoticeHeight: CGFloat = 136

    // A compact field has a persistent label and a two-line editor. Scroll
    // additional fields inside the form so Run stays outside the scroll area.
    static func inputHeight(fieldCount: Int) -> CGFloat {
        let fieldHeight: CGFloat = 80
        let visibleFields = min(fieldCount, 2)
        return CGFloat(visibleFields) * fieldHeight
    }

    struct Sizing: Equatable {
        let minimum: CGSize
        let frame: CGRect
    }

    // Policy works in content coordinates. AppKit alone converts to window chrome.
    private let controlsHeight: CGFloat
    private let showsAnswer: Bool
    private let showsInputs: Bool

    private let settledAnswer: UUID?
    private let preferredHeight: CGFloat

    init(
        height: CGFloat, readerHeight: CGFloat?, showsInputs: Bool, settledAnswer: UUID? = nil,
        contentHeight: CGFloat? = nil
    ) {
        self.settledAnswer = (contentHeight ?? 0) > 0 ? settledAnswer : nil
        preferredHeight =
            self.settledAnswer == nil
            ? Self.preferredReaderHeight
            : min(Self.preferredReaderHeight, max(Self.minimumReaderHeight, ceil(contentHeight ?? 0)))
        // Never feed the flexible viewport back into the minimum on the next pass.
        controlsHeight = ceil(max(0, height - (readerHeight ?? 0)))
        showsAnswer = readerHeight != nil
        self.showsInputs = showsInputs
    }

    func resolve(
        current: CGRect, display: CGRect?, previous: Self?, center: Bool = false,
        manuallyResized: Bool = false
    ) -> Sizing {
        let maxWidth = display?.width ?? .greatestFiniteMagnitude
        let maxHeight = display?.height ?? .greatestFiniteMagnitude
        let required = controlsHeight + (showsAnswer ? Self.minimumReaderHeight : 0)
        let minimum = CGSize(
            width: min(Self.minimumWidth, maxWidth),
            height: min(max(Self.initialHeight, required), maxHeight))
        let changedMode = previous?.showsAnswer != showsAnswer || previous?.showsInputs != showsInputs
        let fitAnswer = settledAnswer != nil && previous?.settledAnswer != settledAnswer && !manuallyResized
        let preferred = controlsHeight + (showsAnswer ? preferredHeight : 0)
        // Within one mode, preserve user sizing unless more room is required.
        let size = CGSize(
            width: min(maxWidth, max(minimum.width, current.width)),
            height: min(maxHeight, max(minimum.height, changedMode || fitAnswer ? preferred : current.height))
        )
        var origin = CGPoint(x: current.minX, y: current.maxY - size.height)
        if let display {
            if center {
                origin = CGPoint(x: display.midX - size.width / 2, y: display.midY - size.height / 2)
            } else {
                origin.x = max(display.minX, min(origin.x, display.maxX - size.width))
                origin.y = max(display.minY, min(origin.y, display.maxY - size.height))
            }
        }
        return Sizing(minimum: minimum, frame: CGRect(origin: origin, size: size))
    }
}
