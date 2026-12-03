import SwiftUI

enum CopyFeedback: Equatable {
    case ready
    case copied(UUID)
    case failed

    @MainActor static func write(
        _ text: String, using write: @MainActor (String) -> Bool = TextClipboard.write
    ) -> Self {
        write(text) ? .copied(UUID()) : .failed
    }
}

struct CopyButton: View {
    let text: String
    let title: String
    var iconOnly = true
    var onCopy: (() -> Void)?
    @State private var feedback = CopyFeedback.ready

    var body: some View {
        VStack(alignment: .trailing, spacing: 4) {
            Button {
                feedback = CopyFeedback.write(text)
                if case .copied = feedback { onCopy?() }
            } label: {
                if case .copied = feedback {
                    ControlLabel(symbol: .copied, title: "Copied", iconOnly: iconOnly)
                } else {
                    ControlLabel(symbol: .copy, title: title, iconOnly: iconOnly)
                }
            }
            .buttonStyle(.borderless)
            .disabled(text.isEmpty)
            .help(feedback == .ready ? title : feedback == .failed ? TextClipboard.failure : "Copied")
            .accessibilityLabel(title)
            .accessibilityValue(accessibilityValue)
            if feedback == .failed {
                AppNotice(message: TextClipboard.failure, tone: .danger)
            }
        }
        .onChange(of: text) { _, _ in feedback = .ready }
        .task(id: feedback) {
            guard case .copied(let id) = feedback else { return }
            do {
                try await Task.sleep(for: .seconds(2))
                if feedback == .copied(id) { feedback = .ready }
            } catch { return }
        }
    }

    private var accessibilityValue: String {
        switch feedback {
        case .ready: ""
        case .copied: "Copied"
        case .failed: TextClipboard.failure
        }
    }
}
