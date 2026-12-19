import Foundation

/// The reader absorbs spare height. Its contents never determine the window size.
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

    let controlsHeight: CGFloat
    let showsAnswer: Bool
    let showsInputs: Bool

    var minimumHeight: CGFloat {
        max(Self.initialHeight, controlsHeight + (showsAnswer ? Self.minimumReaderHeight : 0))
    }

    var preferredHeight: CGFloat {
        max(minimumHeight, controlsHeight + (showsAnswer ? Self.preferredReaderHeight : 0))
    }
}
