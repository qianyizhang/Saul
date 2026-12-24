import EZAgent
import SwiftUI

struct AgentAccessView: View {
    @ObservedObject var access: AgentAccess
    @Environment(\.iconFirst) private var compact
    let finish: () -> Void
    @State private var managing = false
    @State private var finished = false
    private var status: String {
        if access.error != nil { return "Check access" }
        if access.entries.isEmpty { return "Off" }
        guard access.listening else { return "Paused" }
        return access.entries.filter(\.enabled).map(\.name).joined(separator: ", ") + " · Listening"
    }
    var body: some View {
        SettingsDestination(
            name: ControlSymbol.agentAccess.label, value: status,
            icon: ControlSymbol.agentAccess.systemImage,
            help: access.entries.isEmpty ? "Connect an agent" : "Manage agent access"
        ) {
            managing = true
        }.sheet(isPresented: $managing, onDismiss: managerClosed) {
            AgentManager(access: access, onFinish: { finished = true }).iconPresentation(compact)
        }
    }

    private func managerClosed() {
        if finished { finish() }
        finished = false
    }
}

struct AgentManager: View {
    @ObservedObject var access: AgentAccess
    var onFinish: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var invite: String?
    @State private var manual = ""
    @State private var adding = false
    @State var expanded = Set<AgentPair.ID>()
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Agent access")
                Spacer()
                CommandButton(.close, invite == nil ? "Done" : "Cancel") {
                    if invite == nil { onFinish() }
                    dismiss()
                }.keyboardShortcut(.cancelAction)
            }
            if let message = access.error { Text(message).foregroundStyle(DesignTokens.warning) }
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(access.entries) { entry in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(entry.name).fontWeight(.semibold)
                                    Text(
                                        entry.enabled
                                            ? "\(entry.grants.count) of \(Grant.allCases.count) enabled · This Mac"
                                            : "Paused"
                                    )
                                    .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                                }
                                Spacer()
                                Button(entry.enabled ? "Pause" : "Resume") { access.toggle(entry) }
                                    .accessibilityLabel("\(entry.enabled ? "Pause" : "Resume") \(entry.name)")
                            }
                            DisclosureGroup(
                                "Permissions",
                                isExpanded: Binding(
                                    get: { expanded.contains(entry.id) },
                                    set: { open in
                                        if open {
                                            expanded.insert(entry.id)
                                        } else {
                                            expanded.remove(entry.id)
                                        }
                                    })
                            ) {
                                AgentPermissions(
                                    entry: entry, apply: { access.apply($0, to: entry) },
                                    toggle: { access.toggle(entry, $0) })
                                Button("Revoke pairing", role: .destructive) {
                                    access.revoke(entry)
                                }
                            }.disclosureGroupStyle(FullRowDisclosureStyle())
                            if let activity = access.activity[entry.code] {
                                Text(activity).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                            }
                        }
                        Divider()
                    }
                    if access.entries.isEmpty || adding || invite != nil {
                        if let invite {
                            confirmation(invite, requested: true)
                        } else {
                            if access.error == nil { Text("No pending request") }
                            CommandButton(.refresh, "Check again") { invite = access.invitation() }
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
                        CommandButton(.add, "Add agent") {
                            adding = true
                            invite = access.invitation()
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }.font(AppStyle.control).padding(22)
            .frame(width: access.entries.isEmpty ? 480 : 550, height: access.entries.isEmpty ? 300 : 620)
            .onAppear {
                invite = access.invitation()
                if invite == nil, access.entries.count == 1, let entry = access.entries.first {
                    expanded.insert(entry.id)
                }
            }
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
            if drafts {
                onFinish()
                dismiss()
            } else {
                expanded.insert(code)
            }
        } else {
            invite = access.invitation()
        }
    }
}
