import SwiftUI

enum AppStyle {
    static let accent = DesignTokens.primary
    static let subject = DesignTokens.subject
    static let body = DesignTokens.body
    static let control = DesignTokens.control
    static let rowHeight = DesignTokens.spaceControlRow
    static let caption = DesignTokens.caption
    static let secondaryText = DesignTokens.muted
    static let heading = Font.headline
    static let title = DesignTokens.title
    static let wordmark = Font.system(size: DesignTokens.titleSize, weight: .bold)
    static let controlRadius = DesignTokens.radiusControl
}

extension View {
    func notebookEditor(focused: Bool) -> some View {
        textFieldStyle(.plain).font(AppStyle.body)
            .padding(.vertical, 4)
            .overlay(alignment: .bottom) {
                Rectangle().fill(focused ? AppStyle.accent : Color.secondary.opacity(0.35))
                    .frame(height: focused ? 2 : 1).allowsHitTesting(false)
            }
    }

    func notebookRow(selected: Bool) -> some View {
        modifier(NotebookRow(selected: selected))
    }
}

private struct NotebookRow: ViewModifier {
    let selected: Bool
    @State private var hovered = false

    func body(content: Content) -> some View {
        content.font(AppStyle.control).padding(.horizontal, DesignTokens.spaceSm)
            .frame(minHeight: AppStyle.rowHeight)
            .background(
                Color.primary.opacity(selected ? 0.08 : hovered ? 0.05 : 0),
                in: RoundedRectangle(cornerRadius: AppStyle.controlRadius)
            )
            .contentShape(Rectangle())
            .onHover { hovered = $0 }
    }
}

/// Plain row buttons must include transparent label padding in their click target.
struct FullRowButton<Label: View>: View {
    let action: () -> Void
    @ViewBuilder var label: () -> Label

    var body: some View {
        Button(action: action) {
            label().contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

/// Keep disclosure activation on the header, with a full-row mouse and keyboard target.
struct FullRowDisclosureStyle: DisclosureGroupStyle {
    func makeBody(configuration: Configuration) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                configuration.isExpanded.toggle()
            } label: {
                HStack(spacing: DesignTokens.spaceSm) {
                    (configuration.isExpanded ? NativeSymbol.chevronDown : .chevronRight).image
                        .font(.caption2.weight(.semibold)).frame(width: DesignTokens.spaceMd)
                        .accessibilityHidden(true)
                    configuration.label
                }
                .frame(maxWidth: .infinity, minHeight: AppStyle.rowHeight, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(configuration.isExpanded ? "Expanded" : "Collapsed")
            if configuration.isExpanded {
                configuration.content
                    .disclosureGroupStyle(FullRowDisclosureStyle())

            }
        }
    }
}
