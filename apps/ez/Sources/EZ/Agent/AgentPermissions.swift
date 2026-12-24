import EZAgent
import SwiftUI

extension Grant {
    fileprivate var title: String {
        switch self {
        case .settings: "Read settings and prompts"
        case .editSettings: "Edit EZ Actions"
        case .editSharedActions: "Edit shared Actions (Saul and EZ)"
        case .draft: "Read the current draft"
        case .prepareDraft: "Prepare drafts"
        case .runActions: "Run Actions (model charges may apply, results saved in Library)"
        case .showWindow: "Show EZ windows"
        case .library: "Read Library on this Mac (Saul and EZ)"
        case .organizeLibrary: "Organize Library (bookmark, delete, restore)"
        }
    }
}

struct AgentPermissions: View {
    let entry: AgentPair
    let toggle: (Grant) -> Void
    @FocusState private var focus: Grant?

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.spaceSm) {
            Grid(
                alignment: .leading, horizontalSpacing: DesignTokens.spaceSm,
                verticalSpacing: DesignTokens.spaceSm
            ) {
                GridRow {
                    Text("Feature").frame(minWidth: 140, alignment: .leading)
                    Text("Read").frame(minWidth: 96, alignment: .leading)
                    Text("Change").frame(minWidth: 120, alignment: .leading)
                    Text("Use")
                }.font(AppStyle.caption.weight(.semibold)).foregroundStyle(AppStyle.secondaryText)
                Divider()
                GridRow {
                    feature("Library", "Saul and EZ")
                    permission(.library, "Read")
                    permission(.organizeLibrary, "Organize")
                    unsupported
                }
                Divider()
                GridRow {
                    feature("Settings", "Includes prompts")
                    permission(.settings, "Read")
                    permission(.editSettings, "EZ Actions")
                    unsupported
                }
                Divider()
                GridRow {
                    feature("Shared Actions", "Edits affect both apps")
                    inherited
                    permission(.editSharedActions, "Edit")
                    unsupported
                }
                Divider()
                GridRow {
                    feature("Current draft", "Text only · No search")
                    permission(.draft, "Read")
                    permission(.prepareDraft, "Prepare")
                    permission(.runActions, "Run")
                }
                Divider()
                GridRow {
                    feature("EZ windows", "Main and Quick Lookup")
                    unsupported
                    unsupported
                    permission(.showWindow, "Show")
                }
            }.disabled(!entry.enabled)
            Divider()
            VStack(alignment: .leading, spacing: DesignTokens.spaceXs) {
                Text("Model charges may apply · Results saved in Library")
                Text("Changes invalidate previews and run IDs").foregroundStyle(AppStyle.secondaryText)
                DisclosureGroup("Access details") {
                    Text("Turning off Read clears dependent permissions.")
                    Text("Organize allows bookmarks, deletion and restore.")
                    Text("Run sends the current draft to a model.")
                }
            }.font(AppStyle.caption)
        }.padding(.vertical, DesignTokens.spaceSm)
    }

    private func feature(_ name: String, _ scope: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name).fontWeight(.semibold)
            Text(scope).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
        }.fixedSize(horizontal: false, vertical: true)
    }

    private var unsupported: some View {
        Text("—").foregroundStyle(AppStyle.secondaryText).accessibilityLabel("Unsupported")
    }

    private var inherited: some View {
        let allowed = entry.enabled && entry.grants.contains(.settings)
        return Text(!entry.enabled ? "Paused" : allowed ? "✓ Via settings" : "Off · Settings")
            .font(AppStyle.caption).foregroundStyle(allowed ? AppStyle.accent : AppStyle.secondaryText)
    }

    @ViewBuilder private func permission(_ grant: Grant, _ text: String) -> some View {
        if let parent = grant.parent, !entry.grants.contains(parent) {
            Button {
                focus = parent
            } label: {
                HStack(spacing: DesignTokens.spaceXs) {
                    ControlLabel(symbol: .requiresPermission)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(text)
                        Text(grant == .editSharedActions ? "Read settings first" : "Read first")
                            .font(AppStyle.caption)
                    }
                }.fixedSize(horizontal: false, vertical: true)
                    .padding(DesignTokens.spaceXs)
                    .foregroundStyle(DesignTokens.warning)
                    .background(
                        DesignTokens.warningWash, in: RoundedRectangle(cornerRadius: AppStyle.controlRadius)
                    )
                    .contentShape(Rectangle())
            }.buttonStyle(.plain)
                .accessibilityLabel("\(grant.title) requires \(parent.title)")
                .help("Go to \(parent.title)")
        } else {
            let checked = entry.grants.contains(grant)
            Toggle(text, isOn: Binding(get: { checked }, set: { _ in toggle(grant) }))
                .toggleStyle(.checkbox)
                .foregroundStyle(checked && entry.enabled ? AppStyle.accent : Color.primary)
                .frame(minHeight: AppStyle.rowHeight)
                .accessibilityLabel(grant.title)
                .focused($focus, equals: grant)
                .onKeyPress(.space, phases: [.down, .repeat]) { press in
                    guard focus == grant, entry.enabled, press.modifiers.isEmpty else { return .ignored }
                    if press.phase == .down { toggle(grant) }
                    return .handled
                }
        }
    }
}
