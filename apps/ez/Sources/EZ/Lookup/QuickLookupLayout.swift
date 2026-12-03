import Foundation

/// Keep the controls and a usable answer area visible at the smallest panel size.
struct QuickLookupLayout: Equatable {
    static let defaultWidth: CGFloat = 460
    static let minimumWidth: CGFloat = 420
    var showsChoices = false
    let fieldCount: Int
    var noticeCount = 0
    let showsAnswer: Bool
    var showsFollowUp = false
    var showsImageInput = false

    static func inputHeight(fieldCount: Int) -> CGFloat {
        min(160, CGFloat(fieldCount) * 80)
    }

    var minimumHeight: CGFloat {
        // The composer reserves room for validation so filling a field doesn't resize the panel.
        let composerControls: CGFloat = showsChoices ? 82 : 0
        let sectionHeadings: CGFloat = showsChoices && showsAnswer ? 48 : 0
        return max(
            200,
            150 + composerControls + sectionHeadings + Self.inputHeight(fieldCount: fieldCount)
                + (showsImageInput ? 150 : 0) + min(146, CGFloat(noticeCount) * 34) + (showsAnswer ? 118 : 0)
                + (showsFollowUp ? 72 : 0))
    }
    var preferredHeight: CGFloat { minimumHeight + (showsAnswer ? 140 : 0) }
}
