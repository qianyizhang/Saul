import AppKit
import SwiftUI

struct SelectorOption<Value: Equatable>: Equatable {
    var value: Value
    var title: String
    var symbol: String? = nil
    var enabled = true
}

/// The native control fills the allocated width; its title never determines the hitbox.
struct SelectorPicker<Value: Equatable>: View {
    let title: String
    var options: [SelectorOption<Value>]
    var selection: Binding<Value>
    let compact: Bool
    @FocusState private var focused: Bool
    @Environment(\.isEnabled) private var enabled

    init(
        _ title: String, options: [SelectorOption<Value>], selection: Binding<Value>, compact: Bool = false
    ) {
        self.title = title
        self.options = options
        self.selection = selection
        self.compact = compact
    }

    var body: some View {
        let interactive = enabled && options.contains(where: \.enabled)
        SettingsFieldRow(title, alignment: compact ? .firstTextBaseline : .center) {
            let selector = NativeSelector(
                title: title, options: options, selection: selection, compact: compact)
            if compact {
                selector.frame(minWidth: 130, maxWidth: .infinity).frame(height: 24)
            } else {
                let selected = options.first { $0.value == selection.wrappedValue }
                selector
                    .focused($focused)
                    .frame(minWidth: 130, maxWidth: .infinity).frame(height: AppStyle.rowHeight)
                    .overlay {
                        HStack {
                            Text(selected?.title ?? "")
                                .font(AppStyle.control).lineLimit(1)
                                .foregroundStyle(
                                    interactive && selected?.enabled == true
                                        ? DesignTokens.ink : AppStyle.secondaryText)
                            Spacer(minLength: DesignTokens.spaceSm)
                            if interactive {
                                NativeSymbol.chevronDown.image.font(AppStyle.caption)
                                    .foregroundStyle(AppStyle.secondaryText)
                            }
                        }
                        .padding(.horizontal, DesignTokens.spaceMd)
                        .allowsHitTesting(false).accessibilityHidden(true)
                    }
                    .settingsFieldSurface(focused: focused)
            }
        }
        .disabled(!interactive)
    }
}

private struct NativeSelector<Value: Equatable>: NSViewRepresentable {
    var title: String
    var options: [SelectorOption<Value>]
    var selection: Binding<Value>
    let compact: Bool
    @Environment(\.isEnabled) private var enabled

    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func sizeThatFits(_ proposal: ProposedViewSize, nsView: WheelPopUpButton, context: Context) -> CGSize? {
        guard !compact, let width = proposal.width, width.isFinite else { return nil }
        return CGSize(width: width, height: AppStyle.rowHeight)
    }

    func makeNSView(context: Context) -> WheelPopUpButton {
        let view = WheelPopUpButton(frame: .zero, pullsDown: false)
        view.menu?.autoenablesItems = false
        // Settings draws the closed label but leaves the full-width menu, focus and wheel to AppKit.
        view.isTransparent = !compact
        view.controlSize = compact ? .small : .regular
        view.font = .systemFont(ofSize: compact ? NSFont.smallSystemFontSize : DesignTokens.controlSize)
        view.target = context.coordinator
        view.action = #selector(Coordinator.changed(_:))
        view.setContentHuggingPriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.cell?.lineBreakMode = .byTruncatingTail
        return view
    }
    func updateNSView(_ view: WheelPopUpButton, context: Context) {
        context.coordinator.parent = self
        if context.coordinator.options != options {
            view.removeAllItems()
            for option in options {
                // addItem(withTitle:) deduplicates equal titles; menu items must retain distinct values.
                let item = NSMenuItem(title: option.title, action: nil, keyEquivalent: "")
                item.isEnabled = option.enabled
                if let symbol = option.symbol {
                    item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
                }
                view.menu?.addItem(item)
            }
            context.coordinator.options = options
        }
        view.selectItem(at: options.firstIndex { $0.value == selection.wrappedValue } ?? -1)
        view.isEnabled = enabled
        view.setAccessibilityLabel(title)
        let value = compact ? nil : view.titleOfSelectedItem
        view.toolTip = [title, value, enabled ? "Scroll to change" : nil].compactMap { $0 }
            .joined(separator: " · ")
    }
    @MainActor final class Coordinator: NSObject {
        var parent: NativeSelector
        var options: [SelectorOption<Value>] = []
        init(_ parent: NativeSelector) { self.parent = parent }
        @objc func changed(_ sender: NSPopUpButton) {
            guard parent.options.indices.contains(sender.indexOfSelectedItem),
                parent.options[sender.indexOfSelectedItem].enabled
            else { return }
            let value = parent.options[sender.indexOfSelectedItem].value
            guard parent.selection.wrappedValue != value else { return }
            parent.selection.wrappedValue = value
        }
    }
}

struct WheelStepper {
    var accumulated: CGFloat = 0
    var lastStep: TimeInterval = -.infinity
    var lastEvent: TimeInterval = -.infinity

    mutating func step(_ event: NSEvent) -> Int? {
        guard event.momentumPhase.isEmpty else { return nil }
        if event.phase.contains(.began) || event.timestamp - lastEvent > 0.3 { accumulated = 0 }
        lastEvent = event.timestamp
        guard event.scrollingDeltaY != 0 else { return nil }
        if accumulated.sign != event.scrollingDeltaY.sign { accumulated = 0 }
        accumulated += event.scrollingDeltaY
        let threshold: CGFloat = event.hasPreciseScrollingDeltas ? 18 : 1
        guard abs(accumulated) >= threshold, event.timestamp - lastStep >= 0.16 else { return nil }
        let result = accumulated < 0 ? 1 : -1
        accumulated = 0
        lastStep = event.timestamp
        return result
    }
}

private final class WheelPopUpButton: NSPopUpButton {
    private var wheel = WheelStepper()
    override func scrollWheel(with event: NSEvent) {
        guard isEnabled, numberOfItems > 1, abs(event.scrollingDeltaY) >= abs(event.scrollingDeltaX) else {
            super.scrollWheel(with: event)
            return
        }
        guard let step = wheel.step(event) else { return }
        var next = indexOfSelectedItem + step
        while (0..<numberOfItems).contains(next), item(at: next)?.isEnabled != true { next += step }
        guard (0..<numberOfItems).contains(next), next != indexOfSelectedItem else { return }
        selectItem(at: next)
        sendAction(action, to: target)
    }
}
