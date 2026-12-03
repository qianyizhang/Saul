import SwiftUI

extension PresentationTone {
    var foreground: Color {
        switch self {
        case .info: AppStyle.secondaryText
        case .warning: DesignTokens.warning
        case .danger: DesignTokens.danger
        }
    }

    var background: Color {
        switch self {
        case .info: DesignTokens.subtle
        case .warning: DesignTokens.warningWash
        case .danger: DesignTokens.dangerWash
        }
    }
}

struct AppNotice: View {
    let message: String
    let tone: PresentationTone
    var dismiss: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Text(message).textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
            if let dismiss {
                Button(action: dismiss) { ControlLabel(symbol: .close) }
                    .buttonStyle(.plain).accessibilityLabel("Dismiss message")
            }
        }
        .font(AppStyle.caption).foregroundStyle(tone.foreground)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(8).background(tone.background, in: .rect(cornerRadius: AppStyle.controlRadius))
    }
}
