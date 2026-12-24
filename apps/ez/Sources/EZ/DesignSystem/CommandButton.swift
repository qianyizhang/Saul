import SwiftUI

extension EnvironmentValues {
    @Entry var iconFirst = false
}

/// Native buttons keep their operation name even when their caption is hidden.
struct CommandButton: View {
    @Environment(\.iconFirst) private var compact
    private var help: String?
    private var needsCaption = false
    private let image: String
    private let name: String
    private let caption: String
    private let action: () -> Void

    init(
        _ symbol: ControlSymbol, _ name: String? = nil, caption: String? = nil,
        action: @escaping () -> Void
    ) {
        needsCaption = [.save, .run, .stop, .edit].contains(symbol)
        self.image = symbol.systemImage
        self.name = name ?? symbol.label
        self.caption = caption ?? name ?? symbol.label
        self.action = action
    }

    init(
        native symbol: NativeSymbol, _ name: String, caption: String? = nil, help: String? = nil,
        action: @escaping () -> Void
    ) {
        self.help = help
        self.image = symbol.rawValue
        self.name = name
        self.caption = caption ?? name
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            if compact && !needsCaption {
                Label(name, systemImage: image).labelStyle(.iconOnly)
                    .frame(minWidth: 24, minHeight: 24).contentShape(Rectangle())
            } else {
                Text(caption)
            }
        }
        .controlHint(name, help: help)
    }
}
