import SwiftUI

/// macOS-specific chrome. Configured action glyphs use the saved symbol name.
enum NativeSymbol: String, CaseIterable {
    case historyFile = "externaldrive"
    case finder = "folder"
    case credentials = "key"
    case expand = "arrow.up.left.and.arrow.down.right"
    case collapse = "arrow.down.right.and.arrow.up.left"
    case paste = "doc.on.clipboard"
    case draw = "pencil.tip"
    case select = "cursorarrow"
    case duplicate = "plus.square.on.square"
    case restore = "arrow.counterclockwise.circle"
    case hideDraft = "rectangle.bottomhalf.inset.filled"
    case search = "magnifyingglass"
    case pronounce = "speaker.wave.2.fill"
    case chevronRight = "chevron.right"
    case chevronDown = "chevron.down"
    case newDraft = "square.and.pencil"
    case gear = "gearshape"
    case book = "text.book.closed"
    case addText = "textformat"
    case undo = "arrow.uturn.backward"
    case redo = "arrow.uturn.forward"

    var image: Image { Self.actionImage(named: rawValue) }

    static func actionImage(named name: String) -> Image {
        Image(systemName: name)
    }
}
