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
    let label: String
    @ViewBuilder var field: () -> Field

    init(_ label: String, @ViewBuilder field: @escaping () -> Field) {
        self.label = label
        self.field = field
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(label).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                .frame(width: 112, alignment: .leading).accessibilityHidden(true)
            field()
                .accessibilityLabel(label)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

struct SettingsTextEditor: View {
    let label: String
    @Binding var text: String
    let height: CGFloat

    var body: some View {
        SettingsFieldRow(label) {
            TextEditor(text: $text)
                .font(AppStyle.body).frame(height: height)
                .scrollContentBackground(.hidden)
                .padding(6)
                .background(DesignTokens.surface, in: .rect(cornerRadius: AppStyle.controlRadius))
                .overlay {
                    RoundedRectangle(cornerRadius: AppStyle.controlRadius).strokeBorder(DesignTokens.line)
                        .allowsHitTesting(false)
                }
        }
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
            Button(minimum ? "Save" : "Save \(item)", action: save)
                .help("Save \(item)").accessibilityLabel("Save \(item)")
                .buttonStyle(.borderedProminent).disabled(!dirty)
            Spacer()
            if saved {
                Button(minimum ? "Remove" : "Remove \(item)", role: .destructive) {
                    confirmsRemoval = true
                }.help("Remove \(item)").accessibilityLabel("Remove \(item)")
            }
        }
        .alert("Remove \(item)?", isPresented: $confirmsRemoval) {
            Button("Remove", role: .destructive, action: remove)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove this \(item) from saved settings? Earlier answers keep their original request.")
        }
    }
}
