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
    var write: @MainActor (String) -> Bool = TextClipboard.write
    var onCopy: (() -> Void)?
    @State private var feedback = CopyFeedback.ready

    var body: some View {
        Button {
            feedback = CopyFeedback.write(text, using: write)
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
        .controlHint(
            title, help: feedback == .ready ? title : feedback == .failed ? TextClipboard.failure : "Copied"
        )
        .accessibilityValue(accessibilityValue)
        .popover(
            isPresented: Binding(
                get: { feedback == .failed },
                set: { presented in
                    if !presented && feedback == .failed { feedback = .ready }
                })
        ) {
            AppNotice(message: TextClipboard.failure, tone: .danger)
                .frame(width: 260)
                .padding(12)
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
