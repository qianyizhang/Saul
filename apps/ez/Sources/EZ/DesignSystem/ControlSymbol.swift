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
    case overview
    case models
    case actions
    case calls
    case preferences
    case connections
    case minMode
    case muteErrors
    case deepDives
    case shortcuts
    case agentAccess
    case localTools
    case helperSetup
    case history
    case tabs
    case settings
    case passages
    case summaries
    case deleted
    case annotations
    case answer
    case inspect
    case save
    case discard
    case undo
    case previous
    case next
    case groupTabs
    case ask
    case openNotes
    case doneNotes
    case allNotes
    case reply
    case locate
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
        case .overview: return "Overview"
        case .models: return "Models"
        case .actions: return "Actions"
        case .calls: return "Calls"
        case .preferences: return "Preferences"
        case .connections: return "Connections"
        case .minMode: return "Min Mode"
        case .muteErrors: return "Mute error notifications"
        case .deepDives: return "Deep dives"
        case .shortcuts: return "Shortcuts"
        case .agentAccess: return "Agent access"
        case .localTools: return "Local tool access"
        case .helperSetup: return "Helper setup"
        case .history: return "History"
        case .tabs: return "Window"
        case .settings: return "Settings"
        case .passages: return "Passages"
        case .summaries: return "Summaries"
        case .deleted: return "Recently deleted"
        case .annotations: return "Annotations"
        case .answer: return "Answer"
        case .inspect: return "Inspect"
        case .save: return "Save"
        case .discard: return "Discard"
        case .undo: return "Undo"
        case .previous: return "Previous"
        case .next: return "Next"
        case .groupTabs: return "Group"
        case .ask: return "Ask Codex"
        case .openNotes: return "Open"
        case .doneNotes: return "Done"
        case .allNotes: return "All"
        case .reply: return "Reply"
        case .locate: return "Locate"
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
        case .overview: return "square.grid.2x2"
        case .models: return "cube"
        case .actions: return "cursorarrow.click"
        case .calls: return "point.3.connected.trianglepath.dotted"
        case .preferences: return "slider.horizontal.3"
        case .connections: return "powerplug"
        case .minMode: return "viewfinder"
        case .muteErrors: return "bell.slash"
        case .deepDives: return "binoculars"
        case .shortcuts: return "keyboard"
        case .agentAccess: return "person.badge.key"
        case .localTools: return "terminal"
        case .helperSetup: return "wrench"
        case .history: return "clock"
        case .tabs: return "macwindow.on.rectangle"
        case .settings: return "gearshape"
        case .passages: return "book"
        case .summaries: return "doc.text"
        case .deleted: return "archivebox"
        case .annotations: return "text.bubble"
        case .answer: return "bubble.left"
        case .inspect: return "text.viewfinder"
        case .save: return "square.and.arrow.down"
        case .discard: return "arrow.uturn.backward"
        case .undo: return "arrow.uturn.left"
        case .previous: return "chevron.left"
        case .next: return "chevron.right"
        case .groupTabs: return "folder.badge.plus"
        case .ask: return "bubble.left.and.bubble.right"
        case .openNotes: return "circle"
        case .doneNotes: return "checkmark.circle"
        case .allNotes: return "list.bullet"
        case .reply: return "arrowshape.turn.up.left"
        case .locate: return "scope"
        }
    }
}
