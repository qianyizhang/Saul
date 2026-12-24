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

struct AgentAccessView: View {
    @ObservedObject var access: AgentAccess
    @State private var managing = false
    private var status: String {
        if access.error != nil { return "Check access" }
        if access.entries.isEmpty { return "Off" }
        guard access.listening else { return "Paused" }
        return access.entries.filter(\.enabled).map(\.name).joined(separator: ", ") + " · Listening"
    }
    var body: some View {
        HStack {
            Text("Agent access")
            Spacer()
            Text(status).lineLimit(1).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            Button(access.entries.isEmpty ? "Connect…" : "Manage…") { managing = true }
        }.sheet(isPresented: $managing) { AgentManager(access: access) }
    }
}

struct AgentManager: View {
    @ObservedObject var access: AgentAccess
    @Environment(\.dismiss) private var dismiss
    @State private var invite: String?
    @State private var manual = ""
    @State private var adding = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Agent access")
                Spacer()
                Button(invite == nil ? "Done" : "Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            if let message = access.error { Text(message).foregroundStyle(DesignTokens.warning) }
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(access.entries) { entry in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Toggle(
                                    entry.name,
                                    isOn: Binding(get: { entry.enabled }, set: { _ in access.toggle(entry) })
                                ).toggleStyle(.switch)
                                Spacer()
                                Text(
                                    !entry.enabled
                                        ? "Paused"
                                        : entry.grants.isEmpty
                                            ? "Paired only"
                                            : entry.grants == AgentAccess.draftGrants
                                                ? "Drafts and settings" : "Custom"
                                )
                            }
                            if let activity = access.activity[entry.code] {
                                Text(activity).foregroundStyle(AppStyle.secondaryText)
                            }
                            DisclosureGroup("Permissions") {
                                VStack(alignment: .leading, spacing: 8) {
                                    ForEach(Grant.allCases, id: \.self) { grant in
                                        if grant.parent.map({ entry.grants.contains($0) }) ?? true {
                                            Toggle(
                                                grant.title,
                                                isOn: Binding(
                                                    get: { entry.grants.contains(grant) },
                                                    set: { _ in access.toggle(entry, grant) })
                                            ).toggleStyle(.checkbox).padding(
                                                .leading, grant.parent == nil ? 0 : 16
                                            ).disabled(!entry.enabled)
                                        }
                                    }
                                    Button("Revoke pairing", role: .destructive) { access.revoke(entry) }
                                }.padding(.top, 8)
                            }
                        }
                        Divider()
                    }
                    if access.entries.isEmpty || adding || invite != nil {
                        if let invite {
                            confirmation(invite, requested: true)
                        } else {
                            if access.error == nil { Text("No pending request") }
                            Button("Check again") { invite = access.invitation() }
                            DisclosureGroup("Pair manually") {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("Terminal  ·  ez pair codex").textSelection(.enabled)
                                    SettingsTextField(label: "Public pairing code", text: $manual)
                                    if (try? AgentWire.pairing(manual)) != nil {
                                        confirmation(
                                            manual.trimmingCharacters(in: .whitespacesAndNewlines),
                                            requested: false)
                                    }
                                }.padding(.top, 8)
                            }
                        }
                    } else {
                        Button("Add agent") {
                            adding = true
                            invite = access.invitation()
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }.font(AppStyle.control).padding(22).frame(width: 480, height: access.entries.isEmpty ? 300 : 430)
            .onAppear { invite = access.invitation() }
    }
    @ViewBuilder private func confirmation(_ code: String, requested: Bool) -> some View {
        if let (name, _) = try? AgentWire.pairing(code) {
            Grid(alignment: .leading, horizontalSpacing: 24, verticalSpacing: 9) {
                permission("Agent", name)
                if requested { permission("Match code", AgentWire.confirmation(code)) }
                Divider().gridCellUnsizedAxes(.horizontal)
                permission("Drafts", "Read, prepare and show in EZ")
                permission("Settings", "Read prompts and Model Presets")
                permission("Blocked", "Model runs, settings changes and Library")
                permission("Applies to", "All programs using this key")
            }
            HStack {
                Button("Allow draft access") { approve(code, requested, true) }.buttonStyle(
                    .borderedProminent)
                Button("Pair only") { approve(code, requested, false) }.help(
                    "Start without permissions and customize access yourself.")
            }
        }
    }
    private func permission(_ label: String, _ value: String) -> some View {
        GridRow {
            Text(label).foregroundStyle(AppStyle.secondaryText)
            Text(value).fixedSize(horizontal: false, vertical: true)
        }
    }
    private func approve(_ code: String, _ requested: Bool, _ drafts: Bool) {
        access.pair(code, allowDrafts: drafts, requested: requested)
        if access.error == nil {
            manual = ""
            invite = nil
            adding = false
            if drafts { dismiss() }
        } else {
            invite = access.invitation()
        }
    }
}
