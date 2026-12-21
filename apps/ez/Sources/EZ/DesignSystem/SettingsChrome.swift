import SwiftUI

struct SettingsPageHeader<Trailing: View>: View {
    let title: String
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack {
            Text(title).font(AppStyle.heading).accessibilityAddTraits(.isHeader)
            trailing()
        }
        .frame(maxWidth: .infinity, minHeight: AppStyle.rowHeight, alignment: .leading)
    }
}

extension SettingsPageHeader where Trailing == EmptyView {
    init(_ title: String) { self.init(title: title) { EmptyView() } }
}

struct SettingsCard<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        GroupBox { content().padding(10) }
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

struct SettingsReloadButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ControlLabel(symbol: .reload, title: "Reload saved settings")
        }
        .help("Reload saved settings")
        .accessibilityLabel("Reload saved settings")
    }
}

struct SettingsEditButtons: View {
    let item: String
    let minimum: Bool
    let dirty: Bool
    let saved: Bool
    let save: () -> Void
    let remove: () -> Void
    @State private var confirmsRemoval = false

    var body: some View {
        HStack {
            if saved {
                Button(minimum ? "Remove" : "Remove \(item)", role: .destructive) {
                    confirmsRemoval = true
                }.help("Remove \(item)").accessibilityLabel("Remove \(item)")
            }
            Spacer()
            Button(minimum ? "Save" : "Save \(item)", action: save)
                .help("Save \(item)").accessibilityLabel("Save \(item)")
                .buttonStyle(SettingsButtonStyle(primary: true)).disabled(!dirty)
        }
        .buttonStyle(SettingsButtonStyle())
        .padding(.top, DesignTokens.spaceMd)
        .overlay(alignment: .top) { Divider() }
        .alert("Remove \(item)?", isPresented: $confirmsRemoval) {
            Button("Remove", role: .destructive, action: remove)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove this \(item) from saved settings? Earlier answers keep their original request.")
        }
    }
}
