import SwiftUI

private struct HintAnchor: PreferenceKey {
    struct Item {
        let label: String
        let bounds: Anchor<CGRect>
    }

    static var defaultValue: Item? { nil }
    static func reduce(value: inout Item?, nextValue: () -> Item?) {
        value = nextValue() ?? value
    }
}

private struct NamedControl: ViewModifier {
    @Environment(\.iconFirst) private var compact
    let name: String
    let hint: String
    @FocusState private var focused: Bool
    @State private var dismissed = false

    func body(content: Content) -> some View {
        content
            .accessibilityLabel(name).help(hint)
            .focused($focused)
            .onChange(of: focused) { _, _ in dismissed = false }
            .onKeyPress(.escape) {
                guard compact, focused, !dismissed else { return .ignored }
                dismissed = true
                return .handled
            }
            .anchorPreference(key: HintAnchor.self, value: .bounds) {
                compact && focused && !dismissed ? HintAnchor.Item(label: hint, bounds: $0) : nil
            }
    }
}

extension View {
    func controlHint(_ name: String, help: String? = nil) -> some View {
        modifier(NamedControl(name: name, hint: help ?? name))
    }

    /// Draw keyboard hints at the surface boundary so a scrolling editor can't clip them.
    func iconPresentation(_ minimum: Bool) -> some View {
        environment(\.iconFirst, minimum)
            .overlayPreferenceValue(HintAnchor.self) { item in
                if let item {
                    GeometryReader { geometry in
                        let rect = geometry[item.bounds]
                        let below = rect.minY < 42
                        if rect.intersects(CGRect(origin: .zero, size: geometry.size)) {
                            Text(item.label).font(AppStyle.caption)
                                .foregroundStyle(DesignTokens.canvas)
                                .padding(.horizontal, 8).padding(.vertical, 5)
                                .background(DesignTokens.ink, in: .rect(cornerRadius: AppStyle.controlRadius))
                                .frame(maxWidth: min(240, geometry.size.width))
                                .position(
                                    x: min(max(rect.midX, 120), max(120, geometry.size.width - 120)),
                                    y: below ? rect.maxY + 20 : rect.minY - 20)
                        }
                    }.allowsHitTesting(false).accessibilityHidden(true)
                }
            }
    }
}
