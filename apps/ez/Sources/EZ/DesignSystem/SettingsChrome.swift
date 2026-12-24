import SwiftUI

struct SettingsPageHeader<Trailing: View>: View {
    let title: String
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack {
            Text(title).font(.system(size: 22, weight: .semibold)).accessibilityAddTraits(.isHeader)
            trailing()
        }
        .frame(maxWidth: .infinity, minHeight: AppStyle.rowHeight, alignment: .leading)
    }
}

extension SettingsPageHeader where Trailing == EmptyView {
    init(_ title: String) { self.init(title: title) { EmptyView() } }
}

struct SettingsItemRow: View {
    let name: String
    let detail: String
    let status: String
    let warning: Bool
    let open: () -> Void

    var body: some View {
        FullRowButton(action: open) {
            HStack(spacing: 12) {
                Text(name).font(AppStyle.control).frame(width: 208, alignment: .leading)
                Text(detail).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                Spacer(minLength: 8)
                Text(status).font(AppStyle.caption).foregroundStyle(
                    warning ? DesignTokens.danger : AppStyle.secondaryText)
                NativeSymbol.chevronRight.image
            }.frame(minHeight: 40).notebookRow(selected: false)
        }
    }
}

struct SettingsFieldRow<Field: View>: View {
    let label: String?
    let alignment: VerticalAlignment
    @ViewBuilder var field: () -> Field

    init(
        _ label: String? = nil, alignment: VerticalAlignment = .firstTextBaseline,
        @ViewBuilder field: @escaping () -> Field
    ) {
        self.label = label
        self.alignment = alignment
        self.field = field
    }

    var body: some View {
        HStack(alignment: alignment, spacing: DesignTokens.spaceMd) {
            Text(label ?? "").font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .frame(width: 112, alignment: .leading).accessibilityHidden(true)
                .padding(.top, alignment == .top ? DesignTokens.spaceSm : 0)
            Group {
                if let label {
                    field().accessibilityLabel(label)
                } else {
                    field()
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

extension View {
    // Keep native caret placement inside the editor. Only its padding needs a click target.
    fileprivate func settingsTextSurface(_ focus: FocusState<Bool>.Binding) -> some View {
        background {
            Color.clear.contentShape(Rectangle()).onTapGesture { focus.wrappedValue = true }
                .accessibilityHidden(true)
        }
        .settingsFieldSurface(focused: focus.wrappedValue)
    }

    func settingsFieldSurface(focused: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: AppStyle.controlRadius)
        return background(DesignTokens.surface, in: shape)
            .overlay {
                shape.strokeBorder(
                    focused ? AppStyle.accent : AppStyle.secondaryText.opacity(0.74),
                    lineWidth: focused ? 2 : 1
                )
                .allowsHitTesting(false)
            }
    }
}

struct SettingsTextField: View {
    let label: String
    @Binding var text: String
    @FocusState private var focused: Bool

    var body: some View {
        SettingsFieldRow(label, alignment: .center) {
            TextField(label, text: $text)
                .textFieldStyle(.plain).font(AppStyle.control)
                .focused($focused)
                .padding(.horizontal, DesignTokens.spaceMd)
                .frame(minHeight: AppStyle.rowHeight)
                .settingsTextSurface($focused)
        }
    }
}

struct SettingsTextEditor: View {
    let label: String
    @Binding var text: String
    let height: CGFloat
    @FocusState private var focused: Bool

    var body: some View {
        SettingsFieldRow(label, alignment: .top) {
            TextEditor(text: $text).focused($focused)
                .font(AppStyle.body).frame(height: height)
                .scrollContentBackground(.hidden)
                .padding(6)
                .settingsTextSurface($focused)
        }
    }
}

struct SettingsButtonStyle: ButtonStyle {
    var primary = false
    var iconOnly = false
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        let prominent = primary && enabled
        let shape = RoundedRectangle(cornerRadius: AppStyle.controlRadius)
        configuration.label
            .font(AppStyle.control)
            .foregroundStyle(prominent ? DesignTokens.onPrimary : DesignTokens.ink)
            .padding(.horizontal, iconOnly ? 0 : DesignTokens.spaceMd)
            .frame(minWidth: iconOnly ? AppStyle.rowHeight : 72, minHeight: AppStyle.rowHeight)
            .background(prominent ? AppStyle.accent : DesignTokens.subtle, in: shape)
            .overlay {
                shape.strokeBorder(prominent ? AppStyle.accent : DesignTokens.line)
                    .allowsHitTesting(false)
            }
            .contentShape(shape)
            .opacity(enabled ? (configuration.isPressed ? 0.7 : 1) : 0.5)
    }
}

struct SettingsEditButtons: View {
    let item: String
    let locked: Bool
    let back: () -> Void
    let reload: () -> Void
    let dirty: Bool
    let saved: Bool
    let save: () -> Void
    let remove: () -> Void
    @State private var confirmsRemoval = false

    var body: some View {
        HStack {
            Button(dirty ? "Cancel" : "Back", action: back)
            Spacer()
            Menu {
                Button("Reload saved settings", action: reload)
                if saved {
                    Button("Remove \(item)…", role: .destructive) { confirmsRemoval = true }.disabled(
                        dirty || locked)
                }
            } label: {
                ControlLabel(symbol: .more)
            }
            .menuStyle(.borderlessButton).fixedSize().controlHint("More options")
            if dirty {
                Button("Save", action: save).disabled(locked).accessibilityLabel("Save \(item)")
                    .buttonStyle(SettingsButtonStyle(primary: true))
            }
        }
        .buttonStyle(SettingsButtonStyle())
        .alert("Remove \(item)?", isPresented: $confirmsRemoval) {
            Button("Remove", role: .destructive, action: remove)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove this \(item) from saved settings? Earlier answers keep their original request.")
        }
    }
}

/// Use the same leading columns for native switches and navigation buttons.
struct SettingsRowLabel: View {
    static let height: CGFloat = 56
    let name: String
    let icon: String

    var body: some View {
        HStack(spacing: 12) {
            NativeSymbol.actionImage(named: icon).font(.system(size: 16)).frame(width: 34)
                .accessibilityHidden(true)
            Text(name).font(AppStyle.control)
            Spacer(minLength: 4)
        }.contentShape(Rectangle())
    }
}

struct SettingsDestination: View {
    let name: String
    let value: String
    let icon: String
    var trailing: NativeSymbol = .chevronRight
    var help: String?
    let action: () -> Void

    var body: some View {
        FullRowButton(action: action) {
            HStack(spacing: 12) {
                SettingsRowLabel(name: name, icon: icon)
                if !value.isEmpty {
                    Text(value).lineLimit(2).font(AppStyle.control).foregroundStyle(AppStyle.secondaryText)
                }
                trailing.image.font(.system(size: 14)).frame(width: 38)
            }.frame(minHeight: SettingsRowLabel.height)
        }
        .controlHint(name, help: help)
        .accessibilityValue(value)
    }
}
