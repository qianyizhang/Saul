// Generated from design/symbols.json. Run pnpm design:generate; do not edit.
import SwiftUI

enum ControlSymbol: String, CaseIterable {
    case copy
    case copied
    case send
    case refresh
    case reload
    case openWorkspace
    case run
    case pause
    case download
    case edit
    case stop
    case regenerate
    case more
    case details
    case close
    case retry
    case add
    case bookmark
    case trash
    case externalLink
    case chevronDown
    case pin
    case requiresPermission
    case image
    var label: String {
        switch self {
        case .copy: return "Copy"
        case .copied: return "Copied"
        case .send: return "Send"
        case .refresh: return "Refresh"
        case .reload: return "Reload"
        case .openWorkspace: return "Open main window"
        case .run: return "Run"
        case .pause: return "Pause"
        case .download: return "Download"
        case .edit: return "Edit"
        case .stop: return "Stop"
        case .regenerate: return "Regenerate"
        case .more: return "More"
        case .details: return "Details"
        case .close: return "Close"
        case .retry: return "Retry"
        case .add: return "Add"
        case .bookmark: return "Bookmark"
        case .trash: return "Delete"
        case .externalLink: return "Open source"
        case .chevronDown: return "Expand"
        case .pin: return "Pinned"
        case .requiresPermission: return "Requires permission"
        case .image: return "Image"
        }
    }
    var systemImage: String {
        switch self {
        case .copy: return "doc.on.doc"
        case .copied: return "checkmark"
        case .send: return "paperplane"
        case .refresh: return "arrow.triangle.2.circlepath"
        case .reload: return "arrow.clockwise"
        case .openWorkspace: return "macwindow"
        case .run: return "play.fill"
        case .pause: return "pause.fill"
        case .download: return "arrow.down.to.line"
        case .edit: return "pencil"
        case .stop: return "stop.fill"
        case .regenerate: return "sparkles"
        case .more: return "ellipsis"
        case .details: return "info.circle"
        case .close: return "xmark"
        case .retry: return "arrow.counterclockwise"
        case .add: return "plus"
        case .bookmark: return "bookmark"
        case .trash: return "trash"
        case .externalLink: return "arrow.up.right.square"
        case .chevronDown: return "chevron.down"
        case .pin: return "pin"
        case .requiresPermission: return "lock"
        case .image: return "photo"
        }
    }
}
